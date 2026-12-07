import { Controller, Get } from '@nestjs/common';
import { MetricsService } from '../metrics/metrics.service.js';
import { PostgresService } from '../postgres/postgres.service.js';
import { RedisService } from '../redis/redis.service.js';

export interface HealthResponse {
  status: 'ok' | 'degraded';
  checks: {
    redis: boolean;
    postgres: boolean;
    kafka: boolean;
  };
  timestamp: string;
}

@Controller('health')
export class HealthController {
  constructor(
    private readonly redisService: RedisService,
    private readonly postgresService: PostgresService,
    private readonly metricsService: MetricsService,
  ) {}

  @Get()
  async getHealth(): Promise<HealthResponse> {
    const [redis, postgres, kafka] = await Promise.all([
      this.redisService.ping(),
      this.postgresService.ping(),
      this.metricsService.checkKafkaAdminHealth(),
    ]);

    const status = redis && postgres && kafka ? 'ok' : 'degraded';

    return {
      status,
      checks: { redis, postgres, kafka },
      timestamp: new Date().toISOString(),
    };
  }
}
