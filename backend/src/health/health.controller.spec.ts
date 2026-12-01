import { ServiceUnavailableException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { HealthController } from './health.controller';

async function controllerWithDb(up: boolean): Promise<HealthController> {
  const moduleRef = await Test.createTestingModule({
    controllers: [HealthController],
    providers: [{ provide: PrismaService, useValue: { isUp: () => Promise.resolve(up) } }],
  }).compile();
  return moduleRef.get(HealthController);
}

describe('HealthController', () => {
  it('returns ok when the database answers', async () => {
    await expect((await controllerWithDb(true)).check()).resolves.toEqual({
      status: 'ok',
      db: 'up',
    });
  });

  it('throws 503 with db down when the database does not answer', async () => {
    const check = (await controllerWithDb(false)).check();
    await expect(check).rejects.toBeInstanceOf(ServiceUnavailableException);
    await expect(check).rejects.toMatchObject({
      response: { status: 'error', db: 'down' },
    });
  });
});
