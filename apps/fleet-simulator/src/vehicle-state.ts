import { randomUUID } from 'node:crypto';
import type { TelemetryPayload } from '@autopulse/shared';

export interface SimulatedVehicle {
  vin: string;
  speed: number;
  rpm: number;
  engineTemp: number;
  fuelLevel: number;
  lat: number;
  lng: number;
  headingRad: number;
  crashed: boolean;
  overheatUntilMs: number;
}

const BASE_LAT = -23.55052;
const BASE_LNG = -46.633308;

export function generateVin(index: number): string {
  return `9BWZZZ377VT${String(index).padStart(6, '0')}`;
}

export function createVehicleFleetShard(
  startIndex: number,
  count: number,
): SimulatedVehicle[] {
  const vehicles: SimulatedVehicle[] = [];
  for (let i = 0; i < count; i++) {
    const speed = 40 + Math.random() * 60;
    vehicles.push({
      vin: generateVin(startIndex + i),
      speed,
      rpm: Math.round(900 + speed * 32),
      engineTemp: 88 + Math.random() * 7,
      fuelLevel: 25 + Math.random() * 75,
      lat: BASE_LAT + (Math.random() - 0.5) * 0.16,
      lng: BASE_LNG + (Math.random() - 0.5) * 0.16,
      headingRad: Math.random() * Math.PI * 2,
      crashed: false,
      overheatUntilMs: 0,
    });
  }
  return vehicles;
}

export function stepVehicle(
  vehicle: SimulatedVehicle,
  nowMs: number = Date.now(),
): TelemetryPayload | null {
  if (vehicle.crashed) {
    return null;
  }

  const speedDelta = (Math.random() - 0.48) * 6;
  vehicle.speed = Math.min(135, Math.max(15, vehicle.speed + speedDelta));
  vehicle.rpm = Math.min(
    7000,
    Math.max(850, Math.round(850 + vehicle.speed * 34 + (Math.random() - 0.5) * 200)),
  );

  if (nowMs < vehicle.overheatUntilMs) {
    vehicle.engineTemp = 122;
  } else if (vehicle.engineTemp > 96) {
    vehicle.engineTemp = Math.max(92, vehicle.engineTemp - 1.5);
  } else {
    vehicle.engineTemp = Math.min(
      97,
      Math.max(85, vehicle.engineTemp + (Math.random() - 0.5) * 0.6),
    );
  }

  vehicle.fuelLevel =
    vehicle.fuelLevel <= 5 ? 100 : Math.max(0, vehicle.fuelLevel - 0.01);

  vehicle.headingRad += (Math.random() - 0.5) * 0.15;
  const distanceDeg = (vehicle.speed / 3600) * 0.009;
  vehicle.lat += Math.cos(vehicle.headingRad) * distanceDeg;
  vehicle.lng += Math.sin(vehicle.headingRad) * distanceDeg;

  return buildPayload(vehicle, false, nowMs);
}

export function triggerAccidentOnVehicle(
  vehicle: SimulatedVehicle,
  nowMs: number = Date.now(),
): TelemetryPayload {
  vehicle.crashed = true;
  vehicle.speed = 0;
  vehicle.rpm = 0;
  return buildPayload(vehicle, true, nowMs);
}

export function triggerOverheatOnVehicle(
  vehicle: SimulatedVehicle,
  nowMs: number = Date.now(),
  durationMs = 10_000,
): TelemetryPayload {
  vehicle.overheatUntilMs = nowMs + durationMs;
  vehicle.engineTemp = 122;
  return buildPayload(vehicle, false, nowMs);
}

function buildPayload(
  vehicle: SimulatedVehicle,
  airbagDeployed: boolean,
  nowMs: number,
): TelemetryPayload {
  return {
    eventId: randomUUID(),
    vin: vehicle.vin,
    timestamp: new Date(nowMs).toISOString(),
    speed: Number(vehicle.speed.toFixed(2)),
    rpm: vehicle.rpm,
    engineTemp: Number(vehicle.engineTemp.toFixed(2)),
    fuelLevel: Number(vehicle.fuelLevel.toFixed(2)),
    airbagDeployed,
    gps: {
      lat: Number(vehicle.lat.toFixed(6)),
      lng: Number(vehicle.lng.toFixed(6)),
    },
  };
}
