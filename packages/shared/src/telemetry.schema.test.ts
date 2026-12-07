import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  TelemetryPayloadSchema,
  parseTelemetryPayload,
} from './telemetry.schema.js';

describe('TelemetryPayloadSchema', () => {
  const validPayload = {
    eventId: '550e8400-e29b-41d4-a716-446655440000',
    vin: '1HGCM82633A004352',
    timestamp: '2026-12-07T11:26:09Z',
    speed: 112.5,
    rpm: 3200,
    engineTemp: 92.4,
    fuelLevel: 68.5,
    airbagDeployed: false,
    gps: {
      lat: -23.55052,
      lng: -46.633308,
    },
  };

  it('parses a valid telemetry payload with ISO timestamp', () => {
    const parsed = parseTelemetryPayload(validPayload);
    assert.equal(parsed.vin, '1HGCM82633A004352');
    assert.equal(parsed.gps.lat, -23.55052);
  });

  it('parses a valid telemetry payload with epoch timestamp', () => {
    const parsed = parseTelemetryPayload({
      ...validPayload,
      timestamp: 1796642769000,
    });
    assert.equal(parsed.timestamp, 1796642769000);
  });

  it('rejects invalid VIN length and out-of-range GPS coordinates', () => {
    const result = TelemetryPayloadSchema.safeParse({
      ...validPayload,
      vin: 'SHORT_VIN',
      gps: { lat: 120, lng: -46.633308 },
    });
    assert.equal(result.success, false);
  });
});
