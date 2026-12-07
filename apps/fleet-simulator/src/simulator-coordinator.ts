import { randomUUID } from 'node:crypto';
import os from 'node:os';
import { Worker } from 'node:worker_threads';
import type {
  MainToWorkerMessage,
  WorkerInitData,
  WorkerToMainMessage,
} from './worker-protocol.js';

const NORMAL_INTERVAL_MS = 1000;
const SPIKE_INTERVAL_MS = 125; // ~8 Hz * 500 vehicles = ~4,000 msg/s
const SPIKE_DURATION_MS = 30_000;

interface ManagedWorker {
  workerId: number;
  worker: Worker;
  activeVehicles: number;
}

export interface SimulatorStatus {
  activeVehicles: number;
  totalFleetSize: number;
  workerCount: number;
  spikeMode: boolean;
  spikeEndsAt: string | null;
  targetRatePerSecond: number;
}

export interface ActionOutcome {
  vin: string;
  eventId: string;
  activeVehicles: number;
}

export class SimulatorCoordinator {
  private readonly workers: ManagedWorker[] = [];
  private readonly pendingRequests = new Map<
    string,
    {
      resolve: (msg: Extract<WorkerToMainMessage, { type: 'ACTION_RESULT' }>) => void;
      reject: (err: Error) => void;
    }
  >();

  private spikeMode = false;
  private spikeEndsAtMs: number | null = null;
  private spikeTimer: NodeJS.Timeout | null = null;

  constructor(
    private readonly totalFleetSize = Number(process.env.FLEET_SIZE ?? 500),
    private readonly workerCount = Math.min(
      Math.max(1, os.cpus().length),
      Number(process.env.SIMULATOR_WORKERS ?? 4),
    ),
    private readonly mqttUrl = process.env.MQTT_URL ?? 'mqtt://localhost:1883',
  ) {}

  start(): void {
    const baseCount = Math.floor(this.totalFleetSize / this.workerCount);
    const remainder = this.totalFleetSize % this.workerCount;

    let currentStartIndex = 1;
    const workerUrl = new URL('./fleet.worker.js', import.meta.url);

    for (let i = 0; i < this.workerCount; i++) {
      const count = baseCount + (i < remainder ? 1 : 0);
      const initData: WorkerInitData = {
        workerId: i,
        startIndex: currentStartIndex,
        count,
        mqttUrl: this.mqttUrl,
        intervalMs: NORMAL_INTERVAL_MS,
      };
      currentStartIndex += count;

      const worker = new Worker(workerUrl, { workerData: initData });
      const managed: ManagedWorker = {
        workerId: i,
        worker,
        activeVehicles: count,
      };

      worker.on('message', (msg: WorkerToMainMessage) => {
        if (msg.type === 'READY') {
          managed.activeVehicles = msg.activeVehicles;
          return;
        }
        if (msg.type === 'ACTION_RESULT') {
          managed.activeVehicles = msg.activeVehicles;
          const pending = this.pendingRequests.get(msg.requestId);
          if (pending) {
            this.pendingRequests.delete(msg.requestId);
            pending.resolve(msg);
          }
        }
      });

      worker.on('error', (err) => {
        console.error(`[SimulatorCoordinator] Worker ${i} error:`, err);
      });

      this.workers.push(managed);
    }
  }

  async triggerAccident(): Promise<ActionOutcome> {
    const result = await this.dispatchToActiveWorker('TRIGGER_ACCIDENT');
    return {
      vin: result.vin!,
      eventId: result.eventId!,
      activeVehicles: this.getActiveVehicleCount(),
    };
  }

  async triggerOverheat(): Promise<ActionOutcome> {
    const result = await this.dispatchToActiveWorker('TRIGGER_OVERHEAT');
    return {
      vin: result.vin!,
      eventId: result.eventId!,
      activeVehicles: this.getActiveVehicleCount(),
    };
  }

  activateSpikeMode(durationMs = SPIKE_DURATION_MS): SimulatorStatus {
    this.spikeMode = true;
    this.spikeEndsAtMs = Date.now() + durationMs;

    this.broadcast({ type: 'SET_INTERVAL', intervalMs: SPIKE_INTERVAL_MS });

    if (this.spikeTimer) {
      clearTimeout(this.spikeTimer);
    }

    this.spikeTimer = setTimeout(() => {
      this.spikeMode = false;
      this.spikeEndsAtMs = null;
      this.spikeTimer = null;
      this.broadcast({ type: 'SET_INTERVAL', intervalMs: NORMAL_INTERVAL_MS });
    }, durationMs);
    this.spikeTimer.unref();

    return this.getStatus();
  }

  getStatus(): SimulatorStatus {
    const activeVehicles = this.getActiveVehicleCount();
    const intervalMs = this.spikeMode ? SPIKE_INTERVAL_MS : NORMAL_INTERVAL_MS;
    const targetRatePerSecond = Math.round(activeVehicles * (1000 / intervalMs));

    return {
      activeVehicles,
      totalFleetSize: this.totalFleetSize,
      workerCount: this.workers.length,
      spikeMode: this.spikeMode,
      spikeEndsAt: this.spikeEndsAtMs
        ? new Date(this.spikeEndsAtMs).toISOString()
        : null,
      targetRatePerSecond,
    };
  }

  async shutdown(): Promise<void> {
    if (this.spikeTimer) {
      clearTimeout(this.spikeTimer);
      this.spikeTimer = null;
    }

    await Promise.all(
      this.workers.map(
        ({ worker }) =>
          new Promise<void>((resolve) => {
            worker.once('exit', () => resolve());
            worker.postMessage({ type: 'SHUTDOWN' } satisfies MainToWorkerMessage);
          }),
      ),
    );
  }

  private getActiveVehicleCount(): number {
    return this.workers.reduce((sum, w) => sum + w.activeVehicles, 0);
  }

  private broadcast(message: MainToWorkerMessage): void {
    for (const { worker } of this.workers) {
      worker.postMessage(message);
    }
  }

  private async dispatchToActiveWorker(
    type: 'TRIGGER_ACCIDENT' | 'TRIGGER_OVERHEAT',
  ): Promise<Extract<WorkerToMainMessage, { type: 'ACTION_RESULT' }>> {
    const candidates = this.workers.filter((w) => w.activeVehicles > 0);
    if (candidates.length === 0) {
      throw new Error('No active vehicles available in fleet');
    }

    const chosen = candidates[Math.floor(Math.random() * candidates.length)]!;
    const requestId = randomUUID();

    const result = await new Promise<
      Extract<WorkerToMainMessage, { type: 'ACTION_RESULT' }>
    >((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pendingRequests.delete(requestId);
        reject(new Error('Worker action timed out'));
      }, 5000);

      this.pendingRequests.set(requestId, {
        resolve: (msg) => {
          clearTimeout(timeout);
          resolve(msg);
        },
        reject: (err) => {
          clearTimeout(timeout);
          reject(err);
        },
      });

      chosen.worker.postMessage({
        type,
        requestId,
      } satisfies MainToWorkerMessage);
    });

    if (!result.ok) {
      throw new Error(result.error ?? 'Worker action failed');
    }

    return result;
  }
}
