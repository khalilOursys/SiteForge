# Memory limit test (step 14, T038)

**What it shows:** a container that goes over its memory limit is killed by the kernel and restarted, while the other containers of the stack keep running and stay healthy.

**Run on** 2026-12-17, on the development machine (Windows 11, Docker Desktop 28.0.4 on WSL 2, Compose 2.34.0), with the image `siteforge:local` from part A and `docker-compose.prod.yml` (limits for 2 vCPU / 4 GB, see [docker.md](docker.md#limits-t038)). The throwaway service `memhog` (`docker/limits-test.compose.yml`) runs in the same Compose project with a 64 MB limit and no swap. It allocates 4 MB every 100 ms and writes to it, outside V8's heap, so the kernel must kill it at about 60 MB.

## 1. The stack, without `memhog`

A test `.env.prod` (`HTTP_PORT=8080`, `HTTPS_PORT=8443`, `SITE_GENERATOR=stub`, a throwaway database password, removed afterwards):

```console
$ docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --wait
 Container siteforge-prod-db-1  Healthy
 Container siteforge-prod-app-1  Healthy
 Container siteforge-prod-caddy-1  Started
$ docker compose -f docker-compose.prod.yml --env-file .env.prod ps
NAME                     IMAGE             COMMAND                  SERVICE   STATUS                    PORTS
siteforge-prod-app-1     siteforge:local   "siteforge-entrypoint"   app       Up 17 seconds (healthy)   3001/tcp
siteforge-prod-caddy-1   caddy:2           "caddy run --config …"   caddy     Up 1 second               443/udp, 2019/tcp, 0.0.0.0:8080->80/tcp, 0.0.0.0:8443->443/tcp
siteforge-prod-db-1      postgres:16       "docker-entrypoint.s…"   db        Up 29 seconds (healthy)   5432/tcp
$ curl -s http://localhost:8080/api/health          # through Caddy
{"status":"ok","db":"up"}
```

The limits as the kernel applies them inside `app`, and Node's heap ceiling:

```console
$ docker exec siteforge-prod-app-1 sh -c 'cat /sys/fs/cgroup/memory.max /sys/fs/cgroup/memory.swap.max /sys/fs/cgroup/cpu.max /sys/fs/cgroup/pids.max'
2147483648
0
150000 100000
512
$ docker exec siteforge-prod-app-1 node -e "console.log(Math.round(require('v8').getHeapStatistics().heap_size_limit/1048576))"
1048
$ docker exec siteforge-prod-db-1 psql -U siteforge -d siteforge -Atc "show shared_buffers; show max_connections;"
192MB
50
```

### The heaviest normal work fits under the app's limit

Through Caddy: sign up, create a Pack 2 site, generate it (stub), then request a custom design, whose browser checks run headless Chromium inside `app`. The design was `ready` after 38 s. `docker stats` sampled every 2 s during the run showed at most:

```text
siteforge-prod-app-1 567.6MiB / 2GiB  PIDs 104
```

So the work used 28 % of the memory limit and 20 % of the PID limit.

## 2. `memhog` over its limit

```console
$ docker compose -f docker-compose.prod.yml -f docker/limits-test.compose.yml --env-file .env.prod up -d memhog
 Container siteforge-prod-memhog-1  Started
$ sleep 25
$ docker compose -f docker-compose.prod.yml -f docker/limits-test.compose.yml --env-file .env.prod ps --format "table {{.Service}}\t{{.Status}}"
SERVICE   STATUS
app       Up 5 minutes (healthy)
caddy     Up 5 minutes
db        Up 5 minutes (healthy)
memhog    Restarting (137) 1 second ago
$ docker inspect --format '{{.Name}} RestartCount={{.RestartCount}} OOMKilled={{.State.OOMKilled}} ExitCode={{.State.ExitCode}} Memory={{.HostConfig.Memory}}' siteforge-prod-memhog-1
/siteforge-prod-memhog-1 RestartCount=7 OOMKilled=true ExitCode=137 Memory=67108864
$ for c in app db caddy; do docker inspect --format '{{.Name}} RestartCount={{.RestartCount}} Health={{if .State.Health}}{{.State.Health.Status}}{{end}} StartedAt={{.State.StartedAt}}' siteforge-prod-$c-1; done
/siteforge-prod-app-1 RestartCount=0 Health=healthy StartedAt=2026-12-17T07:29:54.976351042Z
/siteforge-prod-db-1 RestartCount=0 Health=healthy StartedAt=2026-12-17T07:29:43.358438871Z
/siteforge-prod-caddy-1 RestartCount=0 Health= StartedAt=2026-12-17T07:30:11.460808418Z
$ docker compose … logs --tail 6 memhog
memhog-1  | memhog: 32 MB
memhog-1  | memhog: 36 MB
memhog-1  | memhog: 40 MB
memhog-1  | memhog: 44 MB
memhog-1  | memhog: 48 MB
memhog-1  | memhog: 52 MB
$ docker events --since 30s --until 0s --filter container=siteforge-prod-memhog-1 --filter event=oom --filter event=die --filter event=start --format '{{.Time}} {{.Action}} exitCode={{index .Actor.Attributes "exitCode"}}'
1797492923 oom exitCode=
1797492923 die exitCode=137
1797492924 start exitCode=
1797492926 oom exitCode=
1797492926 die exitCode=137
1797492930 start exitCode=
1797492931 oom exitCode=
1797492932 die exitCode=137
$ curl -s http://localhost:8080/api/health
{"status":"ok","db":"up"}
```

20 seconds later, `memhog` was still being killed and restarted, and the app kept answering through Caddy:

```console
$ docker inspect --format 'RestartCount={{.RestartCount}} OOMKilled={{.State.OOMKilled}}' siteforge-prod-memhog-1
RestartCount=9 OOMKilled=true
$ for i in 1 2 3 4 5; do curl -s -o /dev/null -w "%{http_code} " http://localhost:8080/api/health; done
200 200 200 200 200
$ docker stats --no-stream --format "table {{.Name}}\t{{.MemUsage}}\t{{.PIDs}}"
NAME                      MEM USAGE / LIMIT     PIDS
siteforge-prod-memhog-1   0B / 0B               0
siteforge-prod-caddy-1    10.38MiB / 128MiB     6
siteforge-prod-app-1      251.9MiB / 2GiB       13
siteforge-prod-db-1       47.23MiB / 768MiB     7
```

(`memhog` shows 0 B because the sample caught it between a kill and its restart.)

## Result

- `memhog` logged 52 MB and was then OOM-killed (`OOMKilled=true`, exit code 137, an `oom` event each time) and restarted by `restart: unless-stopped`, 9 times in about 50 s. Docker spaces the restarts out more and more (a backoff that doubles).
- `app`, `db` and `caddy` were never restarted (`RestartCount=0`, same `StartedAt`), `app` and `db` stayed `healthy`, and `/api/health` kept answering 200 through Caddy.
- The same applies to `app`, `db` and `caddy` with their own limits. If the app goes over 2 GB, the kernel kills only the app, and Docker restarts it while PostgreSQL and Caddy keep running. Caddy has no health check of its own. Step 15 configures it.

## Clean-up

```console
$ docker compose -f docker-compose.prod.yml -f docker/limits-test.compose.yml --env-file .env.prod down -v --remove-orphans
$ rm .env.prod
```

## Run it again

```bash
cp .env.prod.example .env.prod   # a throwaway password; HTTP_PORT=8080 and HTTPS_PORT=8443 if 80/443 are taken
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --wait
docker compose -f docker-compose.prod.yml -f docker/limits-test.compose.yml --env-file .env.prod up -d memhog
sleep 25
docker compose -f docker-compose.prod.yml -f docker/limits-test.compose.yml --env-file .env.prod ps
docker inspect --format '{{.RestartCount}} {{.State.OOMKilled}}' siteforge-prod-memhog-1
docker compose -f docker-compose.prod.yml -f docker/limits-test.compose.yml --env-file .env.prod down -v --remove-orphans
```

On the VPS, stop only `memhog` instead of the whole stack: `docker compose … rm -sf memhog`.
