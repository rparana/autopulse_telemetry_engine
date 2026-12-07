export interface WorkerInitData {
  workerId: number;
  startIndex: number;
  count: number;
  mqttUrl: string;
  intervalMs: number;
}

export type MainToWorkerMessage =
  | { type: 'SET_INTERVAL'; intervalMs: number }
  | { type: 'TRIGGER_ACCIDENT'; requestId: string }
  | { type: 'TRIGGER_OVERHEAT'; requestId: string }
  | { type: 'SHUTDOWN' };

export type WorkerToMainMessage =
  | { type: 'READY'; workerId: number; activeVehicles: number }
  | {
      type: 'ACTION_RESULT';
      requestId: string;
      ok: boolean;
      vin?: string;
      eventId?: string;
      activeVehicles: number;
      error?: string;
    };
