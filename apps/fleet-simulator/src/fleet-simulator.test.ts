import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { TelemetryPayloadSchema } from '@autopulse/shared';
import {
  createVehicleFleetShard,
  stepVehicle,
  triggerAccidentOnVehicle,
  triggerOverheatOnVehicle,
} from './vehicle-state.js';

describe('Fleet Simulator Vehicle State', () => {
  it('generates valid TelemetryPayload conforming to @autopulse/shared', () => {
    const [vehicle] = createVehicleFleetShard(1, 1);
    assert.ok(vehicle);

    const payload = stepVehicle(vehicle, 1_700_000_000_000);
    assert.ok(payload);

    const parsed = TelemetryPayloadSchema.safeParse(payload);
    assert.equal(parsed.success, true);
    assert.equal(payload.vin.length, 17);
  });

  it('immobilizes vehicle after accident and sets speed=0 and airbagDeployed=true', () => {
    const [vehicle] = createVehicleFleetShard(10, 1);
    assert.ok(vehicle);

    const accidentPayload = triggerAccidentOnVehicle(vehicle, 1_700_000_000_000);
    assert.equal(accidentPayload.airbagDeployed, true);
    assert.equal(accidentPayload.speed, 0);
    assert.equal(accidentPayload.rpm, 0);
    assert.equal(TelemetryPayloadSchema.safeParse(accidentPayload).success, true);

    const nextTick = stepVehicle(vehicle, 1_700_000_001_000);
    assert.equal(nextTick, null);
  });

  it('elevates engineTemp to 122C on overheat and cools down after window', () => {
    const [vehicle] = createVehicleFleetShard(20, 1);
    assert.ok(vehicle);

    const now = 1_700_000_000_000;
    const overheatPayload = triggerOverheatOnVehicle(vehicle, now, 10_000);
    assert.equal(overheatPayload.engineTemp, 122);

    const duringWindow = stepVehicle(vehicle, now + 5_000);
    assert.equal(duringWindow?.engineTemp, 122);

    const afterWindow = stepVehicle(vehicle, now + 11_000);
    assert.ok(afterWindow);
    assert.ok(afterWindow.engineTemp < 122);
  });
});
