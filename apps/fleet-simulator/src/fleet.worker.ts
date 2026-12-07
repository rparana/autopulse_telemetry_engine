import { parentPort, workerData } from 'node:worker_threads';
import mqtt, { type MqttClient } from 'mqtt';
import {
  createVehicleFleetShard,
  stepVehicle,
  triggerAccidentOnVehicle,
  triggerOverheatOnVehicle,
  type SimulatedVehicle,
} from './vehicle-state.js';
import type {
  MainToWorkerMessage,
  WorkerInitData,
  WorkerToMainMessage,
} from './worker-protocol.js';

if (!parentPort) {
  throw new Error('fleet.worker.ts must be executed inside a Worker thread');
}

const port = parentPort;
const initData = workerData as WorkerInitData;
const vehicles: SimulatedVehicle[] = createVehicleFleetShard(
  initData.startIndex,
  initData.count,
);

let currentIntervalMs = initData.intervalMs;
let tickTimer: NodeJS.Timeout | null = null;

const client: MqttClient = mqtt.connect(initData.mqttUrl, {
  clientId: `autopulse-sim-w${initData.workerId}-${process.pid}`,
  clean: true,
  reconnectPeriod: 2000,
});

function countActiveVehicles(): number {
  let active = 0;
  for (const v of vehicles) {
    if (!v.crashed) {
      active += 1;
    }
  }
  return active;
}

function pickRandomActiveVehicle(): SimulatedVehicle | null {
  const active = vehicles.filter((v) => !v.crashed);
  if (active.length === 0) {
    return null;
  }
  const idx = Math.floor(Math.random() * active.length);
  return active[idx] ?? null;
}

function publishTelemetry(
  vin: string,
  payload: unknown,
  qos: 0 | 1 | 2 = 0,
): Promise<void> {
  if (!client.connected) {
    return Promise.resolve();
  }

  const topic = `vehicles/${vin}/telemetry`;
  const serialized = JSON.stringify(payload);

  if (qos === 0) {
    client.publish(topic, serialized, { qos: 0 });
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    client.publish(topic, serialized, { qos }, (err) => {
      if (err) {
        reject(err);
        return;
      }
      resolve();
    });
  });
}

function runTick(): void {
  if (!client.connected) {
    return;
  }

  const now = Date.now();
  for (const vehicle of vehicles) {
    const payload = stepVehicle(vehicle, now);
    if (payload) {
      void publishTelemetry(vehicle.vin, payload, 0);
    }
  }
}

function startTickLoop(intervalMs: number): void {
  if (tickTimer) {
    clearInterval(tickTimer);
  }
  currentIntervalMs = intervalMs;
  tickTimer = setInterval(runTick, currentIntervalMs);
}

function post(msg: WorkerToMainMessage): void {
  port.postMessage(msg);
}

client.on('connect', () => {
  if (!tickTimer) {
    startTickLoop(currentIntervalMs);
  }
  post({
    type: 'READY',
    workerId: initData.workerId,
    activeVehicles: countActiveVehicles(),
  });
});

client.on('error', (err) => {
  console.warn(`[Worker ${initData.workerId}] MQTT error: ${err.message}`);
});

port.on('message', async (msg: MainToWorkerMessage) => {
  switch (msg.type) {
    case 'SET_INTERVAL': {
      startTickLoop(msg.intervalMs);
      break;
    }
    case 'TRIGGER_ACCIDENT': {
      const target = pickRandomActiveVehicle();
      if (!target) {
        post({
          type: 'ACTION_RESULT',
          requestId: msg.requestId,
          ok: false,
          activeVehicles: 0,
          error: 'No active vehicles available in shard',
        });
        break;
      }
      const payload = triggerAccidentOnVehicle(target);
      try {
        await publishTelemetry(target.vin, payload, 2);
        post({
          type: 'ACTION_RESULT',
          requestId: msg.requestId,
          ok: true,
          vin: target.vin,
          eventId: payload.eventId,
          activeVehicles: countActiveVehicles(),
        });
      } catch (err) {
        post({
          type: 'ACTION_RESULT',
          requestId: msg.requestId,
          ok: false,
          activeVehicles: countActiveVehicles(),
          error: err instanceof Error ? err.message : String(err),
        });
      }
      break;
    }
    case 'TRIGGER_OVERHEAT': {
      const target = pickRandomActiveVehicle();
      if (!target) {
        post({
          type: 'ACTION_RESULT',
          requestId: msg.requestId,
          ok: false,
          activeVehicles: 0,
          error: 'No active vehicles available in shard',
        });
        break;
      }
      const payload = triggerOverheatOnVehicle(target);
      try {
        await publishTelemetry(target.vin, payload, 1);
        post({
          type: 'ACTION_RESULT',
          requestId: msg.requestId,
          ok: true,
          vin: target.vin,
          eventId: payload.eventId,
          activeVehicles: countActiveVehicles(),
        });
      } catch (err) {
        post({
          type: 'ACTION_RESULT',
          requestId: msg.requestId,
          ok: false,
          activeVehicles: countActiveVehicles(),
          error: err instanceof Error ? err.message : String(err),
        });
      }
      break;
    }
    case 'SHUTDOWN': {
      if (tickTimer) {
        clearInterval(tickTimer);
        tickTimer = null;
      }
      await client.endAsync();
      process.exit(0);
    }
  }
});
