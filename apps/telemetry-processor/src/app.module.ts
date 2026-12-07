import { Module } from '@nestjs/common';
import { ColdPathConsumerService } from './consumers/cold-path.consumer.js';
import { HotPathConsumerService } from './consumers/hot-path.consumer.js';
import { HealthController } from './health/health.controller.js';
import { MetricsController } from './metrics/metrics.controller.js';
import { MetricsService } from './metrics/metrics.service.js';
import { OpsController } from './ops/ops.controller.js';
import { OpsRealtimeService } from './ops/ops-realtime.service.js';
import { PostgresService } from './postgres/postgres.service.js';
import { RedisService } from './redis/redis.service.js';

@Module({
  controllers: [HealthController, MetricsController, OpsController],
  providers: [
    RedisService,
    PostgresService,
    MetricsService,
    OpsRealtimeService,
    HotPathConsumerService,
    ColdPathConsumerService,
  ],
})
export class AppModule {}
