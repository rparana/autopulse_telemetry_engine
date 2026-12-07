import { Controller, Get } from '@nestjs/common';
import {
  MetricsService,
  type ProcessorMetricsSnapshot,
} from './metrics.service.js';

@Controller('metrics')
export class MetricsController {
  constructor(private readonly metricsService: MetricsService) {}

  @Get()
  getMetrics(): Promise<ProcessorMetricsSnapshot> {
    return this.metricsService.getSnapshot();
  }
}
