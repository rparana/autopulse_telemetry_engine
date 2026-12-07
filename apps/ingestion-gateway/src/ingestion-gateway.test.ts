import 'reflect-metadata';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { BadRequestException } from '@nestjs/common';
import { CompressionTypes, type Producer } from 'kafkajs';
import { MetricsService } from './metrics/metrics.service.js';
import { KafkaProducerService } from './kafka/kafka-producer.service.js';
import { MqttIngestionService } from './mqtt/mqtt-ingestion.service.js';
import { TelemetryController } from './telemetry/telemetry.controller.js';

const validPayload = {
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

describe('MetricsService', () => {
  it('tracks sliding 1-second window and totals', () => {
    const metrics = new MetricsService();
    metrics.recordAccepted(1000);
    metrics.recordAccepted(1500);
    metrics.recordRejected();

    const snap1 = metrics.getSnapshot(1800);
    assert.equal(snap1.ingestedPerSecond, 2);
    assert.equal(snap1.totalReceived, 3);
    assert.equal(snap1.totalAccepted, 2);
    assert.equal(snap1.totalRejected, 1);

    const snap2 = metrics.getSnapshot(2200);
    assert.equal(snap2.ingestedPerSecond, 1);
  });
});

describe('KafkaProducerService', () => {
  it('batches messages with vin partition key and GZIP compression and flushes on destroy', async () => {
    const sentRecords: Array<{
      topic: string;
      compression?: CompressionTypes;
      messages: Array<{ key?: unknown; value?: unknown }>;
    }> = [];

    const mockProducer = {
      connect: async () => undefined,
      disconnect: async () => undefined,
      send: async (record: {
        topic: string;
        compression?: CompressionTypes;
        messages: Array<{ key?: unknown; value?: unknown }>;
      }) => {
        sentRecords.push(record);
        return [];
      },
    } as unknown as Producer;

    const service = new KafkaProducerService(mockProducer);
    service.enqueue(validPayload);
    service.enqueue({ ...validPayload, eventId: '550e8400-e29b-41d4-a716-446655440001' });

    await service.onModuleDestroy();

    assert.equal(sentRecords.length, 1);
    assert.equal(sentRecords[0]?.topic, 'vehicle-telemetry-raw');
    assert.equal(sentRecords[0]?.compression, CompressionTypes.GZIP);
    assert.equal(sentRecords[0]?.messages.length, 2);
    assert.equal(sentRecords[0]?.messages[0]?.key, validPayload.vin);
  });
});

describe('MqttIngestionService & TelemetryController', () => {
  it('discards malformed JSON and invalid Zod payloads via MQTT without throwing', () => {
    const metrics = new MetricsService();
    const enqueued: unknown[] = [];
    const mockKafka = {
      enqueue: (p: unknown) => enqueued.push(p),
    } as unknown as KafkaProducerService;

    const mqttService = new MqttIngestionService(mockKafka, metrics);

    mqttService.handleMessage('vehicles/123/telemetry', Buffer.from('{bad-json'));
    mqttService.handleMessage(
      'vehicles/123/telemetry',
      Buffer.from(JSON.stringify({ vin: 'SHORT' })),
    );
    mqttService.handleMessage(
      'vehicles/123/telemetry',
      Buffer.from(JSON.stringify(validPayload)),
    );

    const snapshot = metrics.getSnapshot();
    assert.equal(snapshot.totalReceived, 3);
    assert.equal(snapshot.totalRejected, 2);
    assert.equal(snapshot.totalAccepted, 1);
    assert.equal(enqueued.length, 1);
  });

  it('returns 202 payload on valid HTTP POST and throws BadRequestException on invalid payload', () => {
    const metrics = new MetricsService();
    const enqueued: unknown[] = [];
    const mockKafka = {
      enqueue: (p: unknown) => enqueued.push(p),
    } as unknown as KafkaProducerService;

    const controller = new TelemetryController(mockKafka, metrics);

    const accepted = controller.ingest(validPayload);
    assert.deepEqual(accepted, {
      status: 'accepted',
      eventId: validPayload.eventId,
    });
    assert.equal(enqueued.length, 1);

    assert.throws(() => controller.ingest({ vin: 'INVALID' }), BadRequestException);
    assert.equal(metrics.getSnapshot().totalRejected, 1);
  });
});
