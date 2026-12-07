import {
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { TELEMETRY_CHANNELS } from '@autopulse/shared';
import type { Admin } from 'kafkajs';
import { createKafkaClient } from '../kafka/kafka-client.factory.js';

export interface ConsumerLagSummary {
  emergencyHotPathGroup: number;
  storageColdPathGroup: number;
  totalLag: number;
}

export interface ProcessorMetricsSnapshot {
  processedPerSecond: number;
  totalProcessed: number;
  totalCriticalAlerts: number;
  totalColdPathFlushes: number;
  totalRejected: number;
  consumerLag: ConsumerLagSummary;
}

@Injectable()
export class MetricsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MetricsService.name);
  private readonly windowMs = 1000;
  private readonly processedTimestamps: number[] = [];
  private readonly topic =
    process.env.KAFKA_RAW_TOPIC ?? TELEMETRY_CHANNELS.KAFKA_RAW_TOPIC;
  private admin: Admin;

  private totalProcessed = 0;
  private totalCriticalAlerts = 0;
  private totalColdPathFlushes = 0;
  private totalRejected = 0;

  constructor(
    @Optional() @Inject('KAFKA_ADMIN_OVERRIDE') adminOverride?: Admin,
  ) {
    this.admin = adminOverride ?? createKafkaClient('admin').admin();
  }

  async onModuleInit(): Promise<void> {
    await this.admin.connect();
    this.logger.log('Kafka Admin client connected for Consumer Lag metrics');
  }

  recordProcessed(count = 1, now: number = Date.now()): void {
    this.totalProcessed += count;
    for (let i = 0; i < count; i++) {
      this.processedTimestamps.push(now);
    }
    this.pruneExpired(now);
  }

  recordCriticalAlert(): void {
    this.totalCriticalAlerts += 1;
  }

  recordColdPathFlush(): void {
    this.totalColdPathFlushes += 1;
  }

  recordRejected(): void {
    this.totalRejected += 1;
  }

  async getConsumerLag(): Promise<ConsumerLagSummary> {
    try {
      const topicOffsets = await this.admin.fetchTopicOffsets(this.topic);
      const highWatermarkByPartition = new Map<number, bigint>();
      for (const entry of topicOffsets) {
        highWatermarkByPartition.set(entry.partition, BigInt(entry.high));
      }

      const [emergencyHotPathGroup, storageColdPathGroup] = await Promise.all([
        this.calculateGroupLag(
          TELEMETRY_CHANNELS.KAFKA_HOT_PATH_GROUP,
          highWatermarkByPartition,
        ),
        this.calculateGroupLag(
          TELEMETRY_CHANNELS.KAFKA_COLD_PATH_GROUP,
          highWatermarkByPartition,
        ),
      ]);

      return {
        emergencyHotPathGroup,
        storageColdPathGroup,
        totalLag: emergencyHotPathGroup + storageColdPathGroup,
      };
    } catch (error) {
      this.logger.warn(
        `Unable to calculate Kafka consumer lag: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return {
        emergencyHotPathGroup: 0,
        storageColdPathGroup: 0,
        totalLag: 0,
      };
    }
  }

  async getSnapshot(now: number = Date.now()): Promise<ProcessorMetricsSnapshot> {
    this.pruneExpired(now);
    const consumerLag = await this.getConsumerLag();
    return {
      processedPerSecond: this.processedTimestamps.length,
      totalProcessed: this.totalProcessed,
      totalCriticalAlerts: this.totalCriticalAlerts,
      totalColdPathFlushes: this.totalColdPathFlushes,
      totalRejected: this.totalRejected,
      consumerLag,
    };
  }

  async checkKafkaAdminHealth(): Promise<boolean> {
    try {
      await this.admin.listTopics();
      return true;
    } catch {
      return false;
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.admin.disconnect();
    this.logger.log('Kafka Admin client disconnected cleanly');
  }

  private async calculateGroupLag(
    groupId: string,
    highWatermarkByPartition: Map<number, bigint>,
  ): Promise<number> {
    const offsets = await this.admin.fetchOffsets({
      groupId,
      topics: [this.topic],
    });

    const topicEntry = offsets.find((t) => t.topic === this.topic);
    if (!topicEntry) {
      return 0;
    }

    let lag = 0n;
    for (const partitionOffset of topicEntry.partitions) {
      const high = highWatermarkByPartition.get(partitionOffset.partition) ?? 0n;
      const committed = BigInt(partitionOffset.offset);
      const current = committed < 0n ? 0n : committed;
      if (high > current) {
        lag += high - current;
      }
    }

    return Number(lag);
  }

  private pruneExpired(now: number): void {
    const cutoff = now - this.windowMs;
    while (
      this.processedTimestamps.length > 0 &&
      this.processedTimestamps[0]! < cutoff
    ) {
      this.processedTimestamps.shift();
    }
  }
}
