import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { AppModule } from './app.module.js';
import { OpsRealtimeService } from './ops/ops-realtime.service.js';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    new FastifyAdapter(),
  );

  app.enableCors({ origin: true });
  app.enableShutdownHooks();

  const opsRealtime = app.get(OpsRealtimeService);
  opsRealtime.attachToHttpServer(app.getHttpServer());

  const port = Number(process.env.PROCESSOR_PORT ?? process.env.PORT ?? 3002);
  await app.listen(port, '0.0.0.0');
  Logger.log(
    `AutoPulse Telemetry Processor listening on http://0.0.0.0:${port}`,
    'Bootstrap',
  );
}

void bootstrap();
