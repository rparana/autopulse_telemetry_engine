import {
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import {
  TELEMETRY_CHANNELS,
  TelemetryPayloadSchema,
  type CriticalAlert,
} from '@autopulse/shared';
import type { Consumer } from 'kafkajs';
import { createKafkaClient } from '../kafka/kafka-client.factory.js';
import { MetricsService } from '../metrics/metrics.service.js';
import { RedisService } from '../redis/redis.service.js';

const IDEMPOTENCY_TTL_SECONDS = 86400; // 24 hours
const ENGINE_OVERHEAT_THRESHOLD_C = 115;

@Injectable()
export class HotPathConsumerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(HotPathConsumerService.name);
  private readonly topic =
    process.env.KAFKA_RAW_TOPIC ?? TELEMETRY_CHANNELS.KAFKA_RAW_TOPIC;
  private readonly consumer: Consumer;

  constructor(
    private readonly redisService: RedisService,
    private readonly metricsService: MetricsService,
    @Optional() @Inject('HOT_PATH_CONSUMER_OVERRIDE') consumerOverride?: Consumer,
  ) {
    this.consumer =
      consumerOverride ??
      createKafkaClient('hot-path').consumer({
        groupId: TELEMETRY_CHANNELS.KAFKA_HOT_PATH_GROUP,
      });
  }

  async onModuleInit(): Promise<void> {
    await this.consumer.connect();
    await this.consumer.subscribe({ topic: this.topic, fromBeginning: false });

    await this.consumer.run({
      eachMessage: async ({ message }) => {
        if (!message.value) {
          return;
        }
        await this.processRawMessage(message.value.toString('utf8'));
      },
    });

    this.logger.log(
      `Hot Path consumer started (group: ${TELEMETRY_CHANNELS.KAFKA_HOT_PATH_GROUP}, topic: ${this.topic})`,
    );
  }

  async processRawMessage(rawJson: string): Promise<void> {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawJson);
    } catch {
      this.metricsService.recordRejected();
      this.logger.warn(
        JSON.stringify({
          event: 'hot_path_invalid_json',
          reason: 'Malformed JSON payload discarded',
        }),
      );
      return;
    }

    const validation = TelemetryPayloadSchema.safeParse(parsed);
    if (!validation.success) {
      this.metricsService.recordRejected();
      this.logger.warn(
        JSON.stringify({
          event: 'hot_path_invalid_payload',
          issues: validation.error.issues.map((issue) => ({
            path: issue.path.join('.'),
            message: issue.message,
          })),
        }),
      );
      return;
    }

    const payload = validation.data;
    const isAirbag = payload.airbagDeployed === true;
    const isOverheat = payload.engineTemp > ENGINE_OVERHEAT_THRESHOLD_C;

    if (!isAirbag && !isOverheat) {
      return;
    }

    const acquired = await this.redisService.acquireIdempotencyLock(
      payload.eventId,
      IDEMPOTENCY_TTL_SECONDS,
    );

    if (!acquired) {
      return;
    }

    const alertType = isAirbag ? 'AIRBAG_DEPLOYED' : 'ENGINE_OVERHEAT';
    const alert: CriticalAlert = {
      eventId: payload.eventId,
      vin: payload.vin,
      type: alertType,
      severity: 'CRITICAL',
      status: 'ACTIVE',
      message: isAirbag
        ? `Airbag deployed detected for vehicle ${payload.vin}`
        : `Engine overheat (${payload.engineTemp}°C) detected for vehicle ${payload.vin}`,
      timestamp: new Date().toISOString(),
      payload,
    };

    await this.redisService.publishCriticalAlert(alert);
    this.metricsService.recordCriticalAlert();
  }

  async onModuleDestroy(): Promise<void> {
    await this.consumer.disconnect();
    this.logger.log('Hot Path consumer disconnected cleanly');
  }
}
