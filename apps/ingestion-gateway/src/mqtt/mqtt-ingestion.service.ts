import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { TELEMETRY_CHANNELS, TelemetryPayloadSchema } from '@autopulse/shared';
import mqtt, { type MqttClient } from 'mqtt';
import { KafkaProducerService } from '../kafka/kafka-producer.service.js';
import { MetricsService } from '../metrics/metrics.service.js';

@Injectable()
export class MqttIngestionService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MqttIngestionService.name);
  private readonly mqttUrl = process.env.MQTT_URL ?? 'mqtt://localhost:1883';
  private readonly topic = TELEMETRY_CHANNELS.MQTT_INGESTION_TOPIC;
  private client: MqttClient | null = null;

  constructor(
    private readonly kafkaProducer: KafkaProducerService,
    private readonly metricsService: MetricsService,
  ) {}

  onModuleInit(): void {
    this.client = mqtt.connect(this.mqttUrl, {
      clientId: `autopulse-gateway-${process.pid}`,
      clean: true,
      reconnectPeriod: 2000,
    });

    this.client.on('connect', () => {
      this.logger.log(`Connected to Eclipse Mosquitto at ${this.mqttUrl}`);
      this.client?.subscribe(this.topic, { qos: 0 }, (err) => {
        if (err) {
          this.logger.error(
            `Failed to subscribe to MQTT topic ${this.topic}: ${err.message}`,
          );
          return;
        }
        this.logger.log(`Subscribed to MQTT topic: ${this.topic}`);
      });
    });

    this.client.on('message', (topic, payload) => {
      this.handleMessage(topic, payload);
    });

    this.client.on('error', (err) => {
      this.logger.warn(`MQTT client error: ${err.message}`);
    });
  }

  handleMessage(topic: string, rawPayload: Buffer): void {
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawPayload.toString('utf8'));
    } catch {
      this.metricsService.recordRejected();
      this.logger.warn(
        JSON.stringify({
          event: 'mqtt_invalid_json',
          topic,
          reason: 'Malformed JSON payload discarded',
        }),
      );
      return;
    }

    const validation = TelemetryPayloadSchema.safeParse(parsedJson);
    if (!validation.success) {
      this.metricsService.recordRejected();
      this.logger.warn(
        JSON.stringify({
          event: 'mqtt_invalid_payload',
          topic,
          issues: validation.error.issues.map((issue) => ({
            path: issue.path.join('.'),
            message: issue.message,
          })),
        }),
      );
      return;
    }

    this.metricsService.recordAccepted();
    this.kafkaProducer.enqueue(validation.data);
  }

  async onModuleDestroy(): Promise<void> {
    if (!this.client) {
      return;
    }
    await this.client.endAsync();
    this.client = null;
    this.logger.log('MQTT client disconnected cleanly');
  }
}
