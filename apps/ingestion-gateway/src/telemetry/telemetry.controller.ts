import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Logger,
  Post,
} from '@nestjs/common';
import { TelemetryPayloadSchema } from '@autopulse/shared';
import { KafkaProducerService } from '../kafka/kafka-producer.service.js';
import { MetricsService } from '../metrics/metrics.service.js';

@Controller('v1/telemetry')
export class TelemetryController {
  private readonly logger = new Logger(TelemetryController.name);

  constructor(
    private readonly kafkaProducer: KafkaProducerService,
    private readonly metricsService: MetricsService,
  ) {}

  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  ingest(@Body() body: unknown): { status: 'accepted'; eventId: string } {
    const validation = TelemetryPayloadSchema.safeParse(body);
    if (!validation.success) {
      this.metricsService.recordRejected();
      const errors = validation.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      }));

      this.logger.warn(
        JSON.stringify({
          event: 'http_invalid_payload',
          route: 'POST /v1/telemetry',
          issues: errors,
        }),
      );

      throw new BadRequestException({
        message: 'Invalid telemetry payload',
        errors,
      });
    }

    this.metricsService.recordAccepted();
    this.kafkaProducer.enqueue(validation.data);

    return {
      status: 'accepted',
      eventId: validation.data.eventId,
    };
  }
}
