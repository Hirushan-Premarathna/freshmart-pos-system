import { Logger, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { AppModule } from './app.module';

async function bootstrap() {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);

  const apiPrefix = config.get<string>('API_PREFIX') ?? 'api/v1';
  const port = Number(config.get<string>('PORT') ?? '4000');
  const corsOriginsRaw = config.get<string>('CORS_ORIGINS') ?? 'http://localhost:5173';
  const corsOrigins = corsOriginsRaw
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  app.use(helmet());
  app.enableCors({
    origin: corsOrigins,
    credentials: true,
  });

  app.setGlobalPrefix(apiPrefix);
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  // Interactive Swagger API documentation (disabled automatically in strict prod if desired)
  if (config.get<string>('NODE_ENV') !== 'production') {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('FreshMart Commercial Grocery POS API')
      .setDescription(
        'Multi-tenant SaaS POS backend with PostgreSQL Row-Level Security, Append-Only Ledgers, FEFO Batch Control, Retroactive COGS, and Offline-First Dexie Sync.',
      )
      .setVersion('1.0.0')
      .addBearerAuth()
      .build();
    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document);
  }

  app.enableShutdownHooks();
  await app.listen(port);
  logger.log(`FreshMart POS Commercial Backend listening on http://localhost:${port}/${apiPrefix}`);
  if (config.get<string>('NODE_ENV') !== 'production') {
    logger.log(`Swagger API Docs available at http://localhost:${port}/api/docs`);
  }
}

void bootstrap();
