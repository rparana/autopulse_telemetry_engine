import { Controller, Get } from '@nestjs/common';
import {
  MetricsService,
  type IngestionMetricsSnapshot,
} from './metrics.service.js';

@Controller('metrics')
export class MetricsController {
  constructor(private readonly metricsService: MetricsService) {}

  @Get()
  getMetrics(): IngestionMetricsSnapshot {
    return this.metricsService.getSnapshot();
  }
}
