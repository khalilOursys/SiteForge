# Étude T020 : prise en charge du RDAP pour `.fr` et règles de l'AFNIC

- **Ticket :** T020 (étape 10)
- **Date des tests :** 2 décembre 2026, entre 10 h 33 et 10 h 45 UTC
- **Statut :** résultats consignés, questions ouvertes closes (section 7), recommandations appliquées dans l'étape 10, partie B (section 9).

## 1. Objet

L'étape 09 vérifie la disponibilité d'un domaine côté serveur (`GET /api/domains/check`) en interrogeant `https://rdap.org/domain/{domaine}`, qui redirige vers le registre de l'extension. Cette étude répond à trois questions laissées ouvertes :

1. le registre du `.fr` (l'AFNIC) répond-il en RDAP, et la règle de l'étape 09 (200 → « pris », 404 du registre → « libre », tout le reste → « inconnu ») est-elle juste pour lui ?
2. quelles limites de débit faut-il respecter, chez rdap.org comme chez l'AFNIC ?
3. quelles règles d'éligibilité de l'AFNIC faut-il signaler au client qui choisit un nom en `.fr` ?

## 2. Méthode

- **Poste :** machine de développement en France, connexion grand public (une seule adresse IP, comme le serveur SiteForge en production).
- **Clients :** `curl 8.9.0` (Git Bash, Windows) et le `fetch` de Node 22.23 (le client réellement utilisé par le backend).
- **En-têtes envoyés :** `User-Agent: SiteForge/1.0 (domain availability check)` (celui de `RDAP_USER_AGENT`) et `Accept: application/rdap+json, application/json`.
- **Serveur AFNIC :** trouvé dans le fichier d'amorçage de l'IANA `https://data.iana.org/rdap/dns.json` (publication du 2026-11-20T23:00:03Z) : `.fr` → `https://rdap.nic.fr/`.
- **Cas testés,** chacun via rdap.org (redirection suivie) puis directement sur `rdap.nic.fr` : un `.fr` enregistré (`afnic.fr`), un `.fr` aléatoire non enregistré (`sfx1796207635qz7k.fr`), des noms invalides (`-invalide.fr`, `a_b.fr`, un nom de 64 caractères), la casse (`AFNIC.FR`), un nom internationalisé encodé (`xn--caf-dma.fr`, soit « café.fr ») et un `.eu` (`afnic.eu`).
- **Débit :** 30 requêtes séquentielles sur chaque serveur (`curl`), puis avec Node : 12 requêtes rapides sur rdap.org, 20 séquentielles et deux salves de 8 à 10 requêtes parallèles sur `rdap.nic.fr`. Ces salves ont été volontairement courtes ; elles servent à observer le comportement, pas à mesurer un plafond exact.
- **Noms réservés :** quelques noms que la charte réserve ou interdit, interrogés un par un à 1,5 s d'intervalle.

Commande de base :

```bash
curl -sSL -A 'SiteForge/1.0 (domain availability check)' -H 'Accept: application/rdap+json, application/json' \
  -o /dev/null -w "%{http_code} %{url_effective} %{num_redirects} %{time_total}\n" https://rdap.org/domain/afnic.fr
```

## 3. Résultats

### 3.1 Réponses selon le cas

| Cas | Via rdap.org | Direct `rdap.nic.fr` | Lecture par SiteForge (étape 09) |
|---|---|---|---|
| `afnic.fr` (enregistré) | 302 → 200, 0,50 s | 200, 0,19 s | « pris » (objet RDAP `objectClassName: "domain"`) |
| `.fr` aléatoire (libre) | 302 → 404, 0,29 s | 404, 0,15 s | « libre » (404 du registre après redirection) |
| `-invalide.fr` | 302 → 400, 0,33 s | 400, 0,17 s | « inconnu » (`unexpected-status`) ; refusé avant par `parseDomain()` |
| `a_b.fr` | 302 → 400, 0,31 s | 400, 0,15 s | idem, refusé avant par `parseDomain()` |
| nom de 64 caractères | 302 → 400, 1,21 s | 400, 1,37 s | idem, refusé avant par `parseDomain()` |
| `AFNIC.FR` | 302 → 200 (rdap.org met en minuscules) | 200 | « pris » ; SiteForge met déjà en minuscules |
| `xn--caf-dma.fr` | 302 → 200, 0,64 s | 200, 0,79 s | « pris » |
| `afnic.eu` | **404 sans redirection**, 0,19 s | 404, 1,68 s (non compétent) | « inconnu » (`no-registry`) |

Format des réponses de l'AFNIC :

- **200 :** `Content-Type: application/rdap+json`, objet conforme à RFC 9083 (`objectClassName: "domain"`, `ldhName`, `status`, `events` : création, expiration, dernière modification, `entities`, `nameservers`, `secureDNS`). Aucun bloc `notices` : la réponse ne renvoie pas à des conditions d'utilisation.
- **404 :** `application/json`, `{"errorCode":404,"title":"NOT_FOUND_DOMAIN_NAME_WITH_NAME","descriptions":["No domain corresponding to … has been found"]}`.
- **400 :** `{"errorCode":400,"title":"BAD_REQUEST","descriptions":["The field is incorrect"]}`.
- **En-têtes :** `Cache-Control: no-cache, no-store`, `Access-Control-Allow-Origin: *`, aucun en-tête de quota (`X-RateLimit-*`, `RateLimit-*`) ; seul le 429 porte un `Retry-After`.
- `rdap.nic.fr` répond aussi 404 pour un domaine qui n'est pas de sa compétence (`afnic.eu`) : un 404 de l'AFNIC ne vaut « libre » que pour les extensions qu'elle gère.

La redirection de rdap.org est un **302** vers `https://rdap.nic.fr/domain/{domaine}`, servi par Cloudflare avec `Cache-Control: public, max-age=28800` (8 h). Seule la redirection est mise en cache, pas la réponse du registre.

### 3.2 Débit et limites

| Serveur | Essai | Résultat |
|---|---|---|
| rdap.org | 30 requêtes séquentielles (`curl`) | 10 × 302, puis 20 × **429** avec `Retry-After` de 10 à 3 s (décompte) |
| rdap.org | 12 requêtes en 1 s (Node), 15 s plus tard | 10 × 302, puis 429 (`Retry-After: 10`) ; de nouveau 302 après 11 s |
| rdap.org | 12 requêtes du **même** domaine | 9 × 302, puis 429 : le cache de Cloudflare ne dispense pas du quota |
| rdap.org | `User-Agent: node` (valeur par défaut de Node) | **403** (déjà constaté à l'étape 09) |
| rdap.nic.fr | 30 requêtes séquentielles (`curl`) + 20 (Node) | toutes 404, aucun 429 ; 50 ms à 3,2 s, médiane 0,4 s |
| rdap.nic.fr | 10 puis 8 requêtes **parallèles** | 5 puis 3 × **429** : `Retry-After: 3600`, corps `{"error":{"code":"TooManyConnections","message":"Too many connections from this IP"}}` |
| rdap.nic.fr | requêtes isolées juste après ces salves | toutes 404 mais **≈ 5,1 s chacune** pendant au moins 2 min (pénalité) |
| rdap.nic.fr | une requête quelques minutes après la salve | 200 en 0,25 s, puis 0,19 s : pénalité levée, bien avant les 3 600 s annoncées |
| rdap.nic.fr | `User-Agent: node` | 200 (l'AFNIC ne filtre pas sur l'agent) |

### 3.3 Noms réservés ou interdits par la charte

| Nom | Règle de la charte | Réponse `rdap.nic.fr` | Affichage actuel |
|---|---|---|---|
| `web.fr`, `w3.fr` | réservés à l'AFNIC (art. 2.6, § 38) | 200, statuts « server … prohibited » | « pris » |
| `officeenregistrement.fr` | réservé (§ 38) | 200 | « pris » |
| `nh.fr` | interdit (§ 39) | 200 (enregistré avant la règle) | « pris » |
| `co.fr`, `bl.fr` | interdits (§ 39) | **404** | **« libre » à tort** |
| `…-gouv.fr` | interdit (art. 2.5, § 37) | **404** | **« libre » à tort** |
| `ab--cd.fr` | tiret en 3e et 4e position interdit (art. 2.2, § 20) | 400 | « inconnu » (`parseDomain()` l'accepte) |
| `a.fr`, `x1.fr` | 1 et 2 caractères autorisés en `.fr` (§ 21 ne les interdit que pour .pm, .re, .tf, .wf, .yt) | 200 | « pris » |

Les termes « soumis à examen préalable » (art. 2.4) ne se repèrent pas en RDAP : un tel nom non enregistré répond 404, et la liste publiée par l'AFNIC est volontairement incomplète (§ 25).

### 3.4 Autres extensions proposées (hors périmètre, pour la partie B)

| Extension | Serveur du registre (bootstrap IANA) | Essai direct |
|---|---|---|
| `.com`, `.net` | `https://rdap.verisign.com/com/v1/`, `…/net/v1/` | 200 / 404 en 0,2 s |
| `.org` | `https://rdap.publicinterestregistry.org/rdap/` | 200 / 404 en 0,3 à 0,6 s |
| `.shop` | `https://rdap.gmoregistry.net/rdap/` | 404 pour un nom libre, mais **429 dès la première requête** sur un nom enregistré (`gmo.shop`), en direct (`Retry-After: 0`) comme via rdap.org (`Retry-After: 300`) |
| `.eu` | aucun | pas de RDAP pour `.eu` dans le bootstrap du 2026-11-20 |

## 4. Conclusions

1. **Le `.fr` est pris en charge.** L'AFNIC publie un service RDAP public à `https://rdap.nic.fr/`, référencé par l'IANA, et sa politique d'accès autorise l'interrogation automatisée par le grand public, notamment pour « vérifier la disponibilité d'un nom de domaine » (section 6). La règle de l'étape 09 donne le bon résultat pour un nom enregistré (200 → « pris »), un nom libre (404 → « libre ») et une erreur (400, 429, délai → « inconnu »). Elle reste en place.
2. **La limite de rdap.org est commune à tous les clients de SiteForge.** Toutes les vérifications partent de l'adresse IP du serveur, et rdap.org n'accepte que 10 requêtes par tranche de 10 secondes et par IP. La limite propre à SiteForge (10 vérifications par minute et par client) ne protège donc pas : deux ou trois clients qui vérifient en même temps suffisent à obtenir des 429, donc des « inconnu ». rdap.org recommande lui-même, au-delà d'un usage ponctuel, d'interroger directement les registres à l'aide du fichier d'amorçage. **Recommandation :** interroger directement `rdap.nic.fr` pour le `.fr`, et le registre indiqué par l'IANA pour les autres extensions ; ne garder rdap.org qu'en secours, pour une extension sans serveur connu.
3. **L'AFNIC limite les connexions simultanées par IP et pénalise.** Aucun 429 sur 50 requêtes séquentielles, mais des requêtes parallèles déclenchent `TooManyConnections`, puis un ralentissement d'environ 5,1 s par requête pendant quelques minutes. Or le délai de SiteForge est de 5 s : pendant une pénalité, chaque vérification `.fr` finirait en « inconnu » (`timeout`). Le `Retry-After: 3600` ne correspond pas à la durée observée. **Recommandations :**
   - n'avoir **qu'une requête en cours à la fois** vers un même registre (file d'attente dans `RdapService`) ;
   - après un 429, ne plus interroger ce registre pendant un court délai (par exemple `Retry-After` plafonné à 60 s) et répondre « inconnu » sans appel, pour ne pas prolonger la pénalité ;
   - garder le délai de 5 s : en temps normal l'AFNIC répond en moins de 0,5 s (3,2 s au pire observé), et la file d'attente évite la pénalité.
4. **Le cache de 10 minutes de l'étape 09 reste adapté.** Il économise les requêtes sans masquer longtemps un enregistrement fait entre-temps. L'AFNIC interdit le cache côté navigateur (`no-store`), ce qui ne concerne pas le cache serveur de SiteForge.
5. **« Libre » veut dire « non enregistré », pas « enregistrable ».** Quelques noms interdits par la charte répondent 404. **Recommandation :** refuser dans `shared/src/domain.ts`, pour le `.fr`, les noms interdits de façon certaine (suffixe `-gouv`, listes des § 38 et 39) avec un message clair, et, pour toutes les extensions, les noms avec un tiret en 3e et 4e position sauf le préfixe `xn--` (règle générale des noms de domaine, RFC 5891 § 4.2.3.1). Les termes soumis à examen préalable restent indétectables : le texte affiché au client doit le dire.
6. **Les noms accentués ne sont pas proposés.** L'AFNIC accepte les noms internationalisés (art. 2.2, § 19 : à, é, ç, œ…), mais `sanitizeDomainLabel()` retire les accents. C'est un choix acceptable pour le MVP (les noms ASCII sont les plus courants) ; on le note pour plus tard.
7. **L'éligibilité n'est pas vérifiée par SiteForge.** L'AFNIC ne contrôle pas les demandes a priori (art. 3.1, § 58) mais peut lancer à tout moment une procédure de vérification (art. 3.2, § 65 à 71), et l'enregistrement se fait sous la responsabilité du demandeur (§ 100). SiteForge n'est pas bureau d'enregistrement accrédité : son rôle est d'informer le client avant le choix d'un `.fr` (case à cocher de l'étape 3, déjà présente) avec un texte exact, rédigé et validé en partie B.
8. **`.eu` reste « inconnu ».** Le bootstrap IANA ne référence toujours aucun serveur RDAP pour `.eu`, et rdap.org répond 404 lui-même (`no-registry`). Le comportement de l'étape 09 est le bon.

## 5. Règles de l'AFNIC à retenir (charte de nommage du 6 juillet 2026)

**Éligibilité (art. 5.1, § 90).** « Peuvent demander l'enregistrement ou le renouvellement d'un nom de domaine […] toutes personnes physiques résidant et toutes personnes morales ayant leur siège ou établissement principal : sur le territoire de l'un des états membres de l'union européenne ; sur le territoire des pays suivants : Islande, Liechtenstein, Norvège, Suisse. » C'est le lieu de résidence ou du siège qui compte, pas la nationalité.

**Joignabilité (§ 91 et 92).** Le titulaire et son contact administratif doivent être joignables : un numéro de téléphone et une adresse électronique fonctionnels, des éléments d'identification exacts, mis à jour sans délai par l'intermédiaire du bureau d'enregistrement. Le contact administratif est soumis aux mêmes règles d'éligibilité que le titulaire (§ 96).

**Vérifications (art. 3.1 et 3.2).** Pas de contrôle préalable, sauf pour les termes soumis à examen préalable (§ 58), ni de recherche d'antériorité (§ 59). L'AFNIC peut vérifier l'éligibilité et la joignabilité à tout moment, de sa propre initiative ou sur signalement d'un tiers (§ 65 à 68). Si le titulaire ne justifie pas de son éligibilité : gel du portefeuille pendant 7 jours au plus, puis blocage pendant 30 jours au plus, puis suppression des noms (§ 69 et 70). La situation peut être régularisée à tout moment (§ 71).

**Syntaxe (art. 2.2).** Lettres de l'alphabet français, chiffres et tiret ; noms internationalisés admis (§ 19). Interdits : un nom commençant ou finissant par un tiret, de plus de 63 caractères, ou avec un tiret en 3e et 4e position hors préfixe `xn--` (§ 20). Les noms de 1 et 2 caractères sont autorisés en `.fr` (§ 21).

**Noms soumis à examen préalable (art. 2.4).** L'AFNIC tient une liste, publiée en partie seulement (§ 23 à 25). Le demandeur doit justifier que le nom ne porte pas atteinte à l'ordre public, aux droits de propriété intellectuelle ou de la personnalité, et qu'il n'est pas « identique ou apparenté au nom de la République Française ou d'une collectivité territoriale […] ou d'une institution ou service public national ou local sauf si le demandeur justifie d'un intérêt légitime et agit de bonne foi » (§ 27). Sont aussi concernés les noms `agglo-`, `cc-`, `cg-`, `cr-`, `mairie-` et `ville-` suivis du nom d'une collectivité (§ 34).

**Noms réservés ou interdits (art. 2.5 et 2.6).** `.gouv.fr` est réservé au gouvernement ; les noms finissant par `-gouv.fr` sont interdits (§ 35 à 37). Sont réservés à l'AFNIC : `fr`, `nic`, `www`, `whois`, `web`, `w3`, `office-d-enregistrement`, `officedenregistrement`, `office-enregistrement`, `officeenregistrement`, `officenregistrement`, `asso`, `tm`, `gouv`, `com` (§ 38). Sont interdits : `fr.fr`, `re.fr`, `pm.fr`, `yt.fr`, `tf.fr`, `wf.fr`, `nc.fr`, `pf.fr`, `mf.fr`, `bl.fr`, `gp.fr`, `mq.fr`, `gf.fr`, `co.fr`, `nh.fr` et leurs versions internationalisées (§ 39).

**Responsabilité du titulaire (art. 5.3).** L'enregistrement et l'usage du nom se font sur ses déclarations et sous sa responsabilité (§ 100 et 101) ; il garantit l'AFNIC contre toute réclamation d'un tiers (§ 104).

**Litiges (art. 7.2).** Le titulaire accepte les procédures alternatives de l'AFNIC, SYRELI et PARL EXPERT (§ 144), en plus de la voie judiciaire (art. 7.1).

**Données publiées (art. 8.2 à 8.4).** Les données d'enregistrement sont publiées (Whois, RDAP), mais un titulaire personne physique bénéficie par défaut de la « diffusion restreinte » : aucune donnée personnelle n'est publiée (§ 168 et 169).

**Version applicable (art. 1.3).** La charte opposable est celle en vigueur sur le site de l'AFNIC le jour de la demande (§ 10) ; une nouvelle version s'applique immédiatement aux nouveaux noms (§ 11). Le texte montré aux clients doit donc renvoyer à la charte en ligne plutôt que la recopier.

## 6. Conditions d'utilisation des services RDAP

**AFNIC.** La « Politique de publication et d'accès à l'information et aux systèmes d'enregistrements de noms de domaine » (version du 1er janvier 2023, toujours la dernière publiée au 2 décembre 2026) fait partie de la charte (art. 1.2) :

- elle ouvre au grand public « un accès en lecture automatisable via un service RDAP « API » » (art. 4.1) ;
- elle cite parmi les usages de la base celui de « vérifier la disponibilité d'un nom de domaine » (chapitre 2) ;
- elle annonce des « mesures limitant le nombre de requêtes », dont une « limitation par IP » et un « système de pénalités statiques », sans aucun chiffre (art. 4.2). Les essais de la section 3.2 en donnent l'ordre de grandeur ;
- l'utilisateur doit respecter la loi et le RGPD et s'abstenir de toute collecte des données personnelles consultées (art. 4.2). SiteForge ne lit que le code HTTP et le champ `objectClassName`, ne conserve pas le corps des réponses et ne journalise que le domaine et la cause : il respecte cette règle.

**rdap.org.** Service bénévole sans conditions d'utilisation écrites. Sa page de présentation indique : « Cloudflare limits clients to a maximum of 10 requests in 10 seconds: if you exceed this rate you will get a 429 response », un 403 en cas d'abus, et le conseil, en cas de volume, d'utiliser « a proper RDAP client that uses the bootstrap files instead ». Des limites plus hautes sont possibles en soutenant le service.

**IANA.** Le fichier d'amorçage `dns.json` est servi avec `Cache-Control: max-age=86400` : le relire au plus une fois par jour, ou en garder une copie dans le code pour les six extensions proposées.

## 7. Questions ouvertes et réponses

| # | Question | Réponse |
|---|---|---|
| 1 | L'AFNIC propose-t-elle un RDAP public pour `.fr` ? | Oui : `https://rdap.nic.fr/`, référencé par l'IANA, accès automatisé autorisé au grand public. |
| 2 | rdap.org redirige-t-il les `.fr` vers l'AFNIC ? | Oui : 302 vers `rdap.nic.fr`, redirection mise en cache 8 h. |
| 3 | La règle « 200 pris / 404 du registre libre / reste inconnu » vaut-elle pour `.fr` ? | Oui. Seules réserves : des noms interdits non enregistrés répondent 404 (conclusion 5), et un 404 de l'AFNIC ne vaut que pour ses extensions. |
| 4 | Y a-t-il des limites de débit ? | rdap.org : 10 requêtes par 10 s et par IP, 429 avec `Retry-After`. AFNIC : pas de chiffre publié ; connexions simultanées limitées par IP (429 `TooManyConnections`), puis pénalité d'environ 5 s par requête pendant quelques minutes. |
| 5 | Faut-il appeler l'AFNIC directement ? | Oui, c'est recommandé (conclusion 2), avec une seule requête à la fois et une pause après un 429 (conclusion 3). Décision et mise en œuvre en partie B. |
| 6 | Le délai de 5 s convient-il ? | Oui en temps normal (réponses < 0,5 s, 3,2 s au pire). Il ne suffit pas pendant une pénalité AFNIC, que la file d'attente doit éviter. |
| 7 | Qui peut enregistrer un `.fr` ? | Personnes physiques résidant, personnes morales ayant leur siège ou établissement principal dans l'UE, en Islande, au Liechtenstein, en Norvège ou en Suisse (art. 5.1). |
| 8 | Quels termes sont réservés ou interdits ? | Art. 2.4 à 2.6, résumés en section 5. |
| 9 | SiteForge doit-il vérifier l'éligibilité ? | Non : il informe le client avant le choix d'un `.fr` et recueille son accord (case à cocher). Les vérifications relèvent du bureau d'enregistrement et de l'AFNIC. |
| 10 | Que faire pour `.eu` ? | Rien de plus : pas de RDAP pour `.eu` ; « inconnu » reste la bonne réponse. |

## 8. Sources

- IANA, *RDAP Bootstrap Service Registry for Domain Name Space*, `https://data.iana.org/rdap/dns.json`, publication du 2026-11-20T23:00:03Z, consulté le 2 décembre 2026.
- AFNIC, *Charte de nommage de l'Afnic*, version du 6 juillet 2026, `https://www.afnic.fr/wp-media/uploads/2026/07/afnic-charte-de-nommage-06-07-2026.pdf`, consultée le 2 décembre 2026.
- AFNIC, *Politique de publication et d'accès à l'information et aux systèmes d'enregistrements de noms de domaine*, version du 1er janvier 2023, `https://www.afnic.fr/wp-media/uploads/2022/12/afnic-politique-acces-donnees-2023-01-01.pdf`, indiquée comme en vigueur sur `https://www.afnic.fr/observatoire-ressources/documents/politique-de-registre/`, consultées le 2 décembre 2026.
- RDAP.ORG, page de présentation `https://about.rdap.org/` (« Copyright 2026 », sans date de mise à jour), consultée le 2 décembre 2026.
- IETF, RFC 9224 (amorçage RDAP), RFC 9083 (réponses JSON du RDAP, `objectClassName`), RFC 5891 § 4.2.3.1 (tirets en 3e et 4e position).
- Mesures : essais `curl` et Node du 2 décembre 2026 décrits en section 2.

## 9. Suite donnée (étape 10, partie B, 2 décembre 2026)

- **Texte d'éligibilité :** le bloc `.fr` de l'étape 3 de l'assistant affiche le texte validé le 2 décembre 2026 (décision `afnic-text-approval`) : les conditions de résidence ou de siège, l'exactitude des coordonnées, les noms réservés et le sens de « libre », la responsabilité du titulaire, un lien vers la charte en vigueur (`https://www.afnic.fr/observatoire-ressources/documents/charte-nommage/`) et la case « J'ai lu ces règles et je confirme que le titulaire du nom (moi-même ou mon entreprise) les respecte. ». Toute modification de ce texte demande une nouvelle validation.
- **Registres interrogés directement** (conclusion 2, décision `rdap-fixes`) : `RdapService` appelle `rdap.nic.fr` pour le `.fr` et le registre indiqué par l'IANA pour `.com`, `.net`, `.org` et `.shop` ; rdap.org ne sert plus que pour `.eu`. Essai réel après la modification : `afnic.fr` « pris », un `.fr` aléatoire « libre », mêmes résultats en `.com` et `.org`, `europa.eu` « inconnu ».
- **Une requête à la fois par registre et pause après un 429** (conclusion 3) : six vérifications `.fr` lancées en même temps passent l'une après l'autre en 0,45 s au total, sans 429, là où des requêtes parallèles brutes en recevaient. Après un 429, le registre n'est plus appelé pendant son `Retry-After`, plafonné à 60 s (10 s s'il manque ou vaut 0) ; la réponse est alors « inconnu » avec le message « limite temporairement les requêtes ». Le délai de 5 s est inchangé.
- **Règles de nom plus strictes** (conclusion 5) : `shared/src/domain.ts` refuse les tirets en 3e et 4e position (sauf `xn--`) pour toutes les extensions, et, en `.fr`, les noms des § 38 et 39 de la charte et ceux qui finissent par `-gouv`, avec le message « Ce nom ne peut pas être enregistré en .fr : il est réservé ou interdit par la charte de nommage de l'AFNIC. Choisissez un autre nom. », dans l'assistant comme dans l'API.
- **Non traité :** les noms accentués (conclusion 6) restent hors MVP. La liste des registres (`RDAP_REGISTRIES`) est une copie du bootstrap IANA : à revérifier quand une extension est ajoutée ou si `.eu` obtient un serveur RDAP (rdap.org le prendra alors en charge sans changement de code).
