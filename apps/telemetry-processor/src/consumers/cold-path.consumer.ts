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
  type TelemetryPayload,
  type VehicleDigitalTwin,
} from '@autopulse/shared';
import type { Consumer } from 'kafkajs';
import { createKafkaClient } from '../kafka/kafka-client.factory.js';
import { MetricsService } from '../metrics/metrics.service.js';
import { PostgresService } from '../postgres/postgres.service.js';
import { RedisService } from '../redis/redis.service.js';

const MAX_BATCH_SIZE = 500;
const FLUSH_INTERVAL_MS = 2000;

@Injectable()
export class ColdPathConsumerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ColdPathConsumerService.name);
  private readonly topic =
    process.env.KAFKA_RAW_TOPIC ?? TELEMETRY_CHANNELS.KAFKA_RAW_TOPIC;
  private readonly consumer: Consumer;

  private buffer: TelemetryPayload[] = [];
  private pendingOffsets = new Map<number, string>();
  private flushTimer: NodeJS.Timeout | null = null;
  private isFlushing = false;

  constructor(
    private readonly postgresService: PostgresService,
    private readonly redisService: RedisService,
    private readonly metricsService: MetricsService,
    @Optional() @Inject('COLD_PATH_CONSUMER_OVERRIDE') consumerOverride?: Consumer,
  ) {
    this.consumer =
      consumerOverride ??
      createKafkaClient('cold-path').consumer({
        groupId: TELEMETRY_CHANNELS.KAFKA_COLD_PATH_GROUP,
      });
  }

  async onModuleInit(): Promise<void> {
    await this.consumer.connect();
    await this.consumer.subscribe({ topic: this.topic, fromBeginning: false });

    this.flushTimer = setInterval(() => {
      void this.flush();
    }, FLUSH_INTERVAL_MS);
    this.flushTimer.unref();

    await this.consumer.run({
      autoCommit: false,
      eachMessage: async ({ partition, message }) => {
        if (!message.value) {
          return;
        }
        await this.enqueueRawMessage(
          partition,
          message.offset,
          message.value.toString('utf8'),
        );
      },
    });

    this.logger.log(
      `Cold Path consumer started (group: ${TELEMETRY_CHANNELS.KAFKA_COLD_PATH_GROUP}, topic: ${this.topic})`,
    );
  }

  async enqueueRawMessage(
    partition: number,
    offset: string,
    rawJson: string,
  ): Promise<void> {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawJson);
    } catch {
      this.metricsService.recordRejected();
      this.logger.warn(
        JSON.stringify({
          event: 'cold_path_invalid_json',
          partition,
          offset,
          reason: 'Malformed JSON payload discarded',
        }),
      );
      this.trackOffset(partition, offset);
      return;
    }

    const validation = TelemetryPayloadSchema.safeParse(parsed);
    if (!validation.success) {
      this.metricsService.recordRejected();
      this.logger.warn(
        JSON.stringify({
          event: 'cold_path_invalid_payload',
          partition,
          offset,
          issues: validation.error.issues.map((issue) => ({
            path: issue.path.join('.'),
            message: issue.message,
          })),
        }),
      );
      this.trackOffset(partition, offset);
      return;
    }

    this.buffer.push(validation.data);
    this.trackOffset(partition, offset);

    if (this.buffer.length >= MAX_BATCH_SIZE) {
      await this.flush();
    }
  }

  async flush(): Promise<void> {
    if (this.isFlushing) {
      return;
    }

    if (this.buffer.length === 0 && this.pendingOffsets.size === 0) {
      return;
    }

    this.isFlushing = true;
    const batch = this.buffer;
    const offsetsToCommit = this.pendingOffsets;
    this.buffer = [];
    this.pendingOffsets = new Map<number, string>();

    try {
      if (batch.length > 0) {
        await this.postgresService.bulkInsertTelemetry(batch);

        const nowIso = new Date().toISOString();
        const twins: VehicleDigitalTwin[] = batch.map((event) => ({
          ...event,
          updatedAt: nowIso,
          status:
            event.airbagDeployed || event.engineTemp > 115
              ? 'CRITICAL'
              : event.fuelLevel < 15
                ? 'WARNING'
                : 'NORMAL',
        }));

        await this.redisService.updateDigitalTwinsBatch(twins);
        this.metricsService.recordProcessed(batch.length);
        this.metricsService.recordColdPathFlush();
      }

      if (offsetsToCommit.size > 0) {
        const topicPartitions = Array.from(offsetsToCommit.entries()).map(
          ([partition, nextOffset]) => ({
            topic: this.topic,
            partition,
            offset: nextOffset,
          }),
        );
        await this.consumer.commitOffsets(topicPartitions);
      }
    } catch (error) {
      this.logger.error(
        `Cold Path flush failed for ${batch.length} events; offsets were not committed`,
        error instanceof Error ? error.stack : String(error),
      );
      // Restore batch at the front so it can be retried on next flush
      this.buffer = [...batch, ...this.buffer];
      for (const [partition, nextOffset] of offsetsToCommit.entries()) {
        if (!this.pendingOffsets.has(partition)) {
          this.pendingOffsets.set(partition, nextOffset);
        }
      }
    } finally {
      this.isFlushing = false;
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
      this.flushTimer = null;
    }

    while (this.isFlushing) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }

    await this.flush();
    await this.consumer.disconnect();
    this.logger.log('Cold Path consumer disconnected cleanly');
  }

  private trackOffset(partition: number, offset: string): void {
    const nextOffset = (BigInt(offset) + 1n).toString();
    const existing = this.pendingOffsets.get(partition);
    if (!existing || BigInt(nextOffset) > BigInt(existing)) {
      this.pendingOffsets.set(partition, nextOffset);
    }
  }
}
