import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { HealthController } from './health/health.controller';

@Module({
  imports: [
    // Reads backend/.env: every backend script (npm -w backend, Jest) runs with backend/ as cwd.
    ConfigModule.forRoot({ isGlobal: true, envFilePath: '.env' }),
  ],
  controllers: [HealthController],
})
export class AppModule {}
