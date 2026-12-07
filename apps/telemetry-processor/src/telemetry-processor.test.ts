import 'reflect-metadata';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Admin, Consumer } from 'kafkajs';
import type { CriticalAlert, TelemetryPayload } from '@autopulse/shared';
import { ColdPathConsumerService } from './consumers/cold-path.consumer.js';
import { HotPathConsumerService } from './consumers/hot-path.consumer.js';
import { HealthController } from './health/health.controller.js';
import { MetricsService } from './metrics/metrics.service.js';
import type { PostgresService } from './postgres/postgres.service.js';
import type { RedisService } from './redis/redis.service.js';

const basePayload: TelemetryPayload = {
  eventId: '550e8400-e29b-41d4-a716-446655440000',
  vin: '1HGCM82633A004352',
  timestamp: '2026-12-07T11:26:09Z',
  speed: 105,
  rpm: 3100,
  engineTemp: 91,
  fuelLevel: 72,
  airbagDeployed: false,
  gps: { lat: -23.55052, lng: -46.633308 },
};

const createMockAdmin = (lagPartitions = { hot: '8', cold: '5' }): Admin =>
  ({
    connect: async () => undefined,
    disconnect: async () => undefined,
    listTopics: async () => ['vehicle-telemetry-raw'],
    fetchTopicOffsets: async () => [
      { partition: 0, offset: '10', high: '10', low: '0' },
    ],
    fetchOffsets: async ({ groupId }: { groupId: string }) => [
      {
        topic: 'vehicle-telemetry-raw',
        partitions: [
          {
            partition: 0,
            offset:
              groupId === 'emergency-hot-path-group'
                ? lagPartitions.hot
                : lagPartitions.cold,
            metadata: null,
          },
        ],
      },
    ],
  }) as unknown as Admin;

describe('HotPathConsumerService', () => {
  it('publishes CriticalAlert once per eventId on airbagDeployed or engineTemp > 115 and discards poison pills', async () => {
    const seenIds = new Set<string>();
    const publishedAlerts: CriticalAlert[] = [];

    const mockRedis = {
      acquireIdempotencyLock: async (eventId: string) => {
        if (seenIds.has(eventId)) return false;
        seenIds.add(eventId);
        return true;
      },
      publishCriticalAlert: async (alert: CriticalAlert) => {
        publishedAlerts.push(alert);
      },
    } as unknown as RedisService;

    const metrics = new MetricsService(createMockAdmin());
    const mockConsumer = {
      disconnect: async () => undefined,
    } as unknown as Consumer;

    const hotPath = new HotPathConsumerService(mockRedis, metrics, mockConsumer);

    // Poison pill
    await hotPath.processRawMessage('{bad-json');
    // Normal event (no alert)
    await hotPath.processRawMessage(JSON.stringify(basePayload));
    // Critical airbag event (first time)
    const criticalEvent: TelemetryPayload = {
      ...basePayload,
      eventId: '550e8400-e29b-41d4-a716-446655440001',
      airbagDeployed: true,
    };
    await hotPath.processRawMessage(JSON.stringify(criticalEvent));
    // Duplicate critical event (idempotency should block)
    await hotPath.processRawMessage(JSON.stringify(criticalEvent));
    // Engine overheat event
    await hotPath.processRawMessage(
      JSON.stringify({
        ...basePayload,
        eventId: '550e8400-e29b-41d4-a716-446655440002',
        engineTemp: 121.5,
      }),
    );

    assert.equal(publishedAlerts.length, 2);
    assert.equal(publishedAlerts[0]?.type, 'AIRBAG_DEPLOYED');
    assert.equal(publishedAlerts[0]?.status, 'ACTIVE');
    assert.equal(publishedAlerts[1]?.type, 'ENGINE_OVERHEAT');
  });
});

describe('ColdPathConsumerService', () => {
  it('flushes bulkInsert + Redis Digital Twin pipeline before committing Kafka offsets', async () => {
    const insertedBatches: TelemetryPayload[][] = [];
    const committedOffsets: Array<Array<{ partition: number; offset: string }>> = [];
    let twinUpdates = 0;

    const mockPostgres = {
      bulkInsertTelemetry: async (events: TelemetryPayload[]) => {
        insertedBatches.push(events);
      },
    } as unknown as PostgresService;

    const mockRedis = {
      updateDigitalTwinsBatch: async (twins: unknown[]) => {
        twinUpdates += twins.length;
      },
    } as unknown as RedisService;

    const mockConsumer = {
      commitOffsets: async (
        offsets: Array<{ topic: string; partition: number; offset: string }>,
      ) => {
        committedOffsets.push(offsets);
      },
      disconnect: async () => undefined,
    } as unknown as Consumer;

    const metrics = new MetricsService(createMockAdmin());
    const coldPath = new ColdPathConsumerService(
      mockPostgres,
      mockRedis,
      metrics,
      mockConsumer,
    );

    await coldPath.enqueueRawMessage(0, '41', JSON.stringify(basePayload));
    await coldPath.enqueueRawMessage(
      0,
      '42',
      JSON.stringify({
        ...basePayload,
        eventId: '550e8400-e29b-41d4-a716-446655440009',
      }),
    );

    await coldPath.flush();

    assert.equal(insertedBatches.length, 1);
    assert.equal(insertedBatches[0]?.length, 2);
    assert.equal(twinUpdates, 2);
    assert.equal(committedOffsets.length, 1);
    assert.equal(committedOffsets[0]?.[0]?.offset, '43');
  });

  it('does not commit offsets when bulkInsert fails', async () => {
    let committed = false;

    const failingPostgres = {
      bulkInsertTelemetry: async () => {
        throw new Error('DB connection lost');
      },
    } as unknown as PostgresService;

    const mockRedis = {
      updateDigitalTwinsBatch: async () => undefined,
    } as unknown as RedisService;

    const mockConsumer = {
      commitOffsets: async () => {
        committed = true;
      },
      disconnect: async () => undefined,
    } as unknown as Consumer;

    const metrics = new MetricsService(createMockAdmin());
    const coldPath = new ColdPathConsumerService(
      failingPostgres,
      mockRedis,
      metrics,
      mockConsumer,
    );

    await coldPath.enqueueRawMessage(0, '10', JSON.stringify(basePayload));
    await coldPath.flush();

    assert.equal(committed, false);
  });
});

describe('MetricsService & HealthController', () => {
  it('computes processedPerSecond, consumerLag, and health status', async () => {
    const metrics = new MetricsService(createMockAdmin({ hot: '7', cold: '4' }));
    metrics.recordProcessed(3, 1000);

    const snapshot = await metrics.getSnapshot(1500);
    assert.equal(snapshot.processedPerSecond, 3);
    assert.equal(snapshot.consumerLag.emergencyHotPathGroup, 3);
    assert.equal(snapshot.consumerLag.storageColdPathGroup, 6);
    assert.equal(snapshot.consumerLag.totalLag, 9);

    const healthOk = new HealthController(
      { ping: async () => true } as unknown as RedisService,
      { ping: async () => true } as unknown as PostgresService,
      metrics,
    );
    const resOk = await healthOk.getHealth();
    assert.equal(resOk.status, 'ok');

    const healthDegraded = new HealthController(
      { ping: async () => false } as unknown as RedisService,
      { ping: async () => true } as unknown as PostgresService,
      metrics,
    );
    const resDegraded = await healthDegraded.getHealth();
    assert.equal(resDegraded.status, 'degraded');
  });
});
