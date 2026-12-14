import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';

async function bootstrap() {
  // rawBody: the Stripe webhook checks its signature on the exact bytes (step 45).
  const app = await NestFactory.create(AppModule, { rawBody: true });
  configureApp(app);
  const port = app.get(ConfigService).get<number>('PORT', 3001);
  await app.listen(port);
}
void bootstrap();
