import { Module } from '@nestjs/common';
import { KafkaProducerService } from './kafka/kafka-producer.service.js';
import { MetricsController } from './metrics/metrics.controller.js';
import { MetricsService } from './metrics/metrics.service.js';
import { MqttIngestionService } from './mqtt/mqtt-ingestion.service.js';
import { TelemetryController } from './telemetry/telemetry.controller.js';

@Module({
  controllers: [TelemetryController, MetricsController],
  providers: [MetricsService, KafkaProducerService, MqttIngestionService],
})
export class AppModule {}
