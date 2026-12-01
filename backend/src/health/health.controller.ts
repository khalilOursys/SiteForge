import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { Public } from '../auth/decorators';
import { PrismaService } from '../prisma/prisma.service';

export type HealthStatus = { status: 'ok'; db: 'up' };

@Public()
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  /** 200 `{ status: 'ok', db: 'up' }`, or 503 `{ status: 'error', db: 'down' }`. */
  @Get()
  async check(): Promise<HealthStatus> {
    if (!(await this.prisma.isUp())) {
      throw new ServiceUnavailableException({ status: 'error', db: 'down' });
    }
    return { status: 'ok', db: 'up' };
  }
}
