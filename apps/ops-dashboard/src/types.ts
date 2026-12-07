import type { CriticalAlert, VehicleDigitalTwin } from '@autopulse/shared';

export interface GatewayMetricsSummary {
  ingestedPerSecond: number;
  totalReceived: number;
  totalAccepted: number;
  totalRejected: number;
  online: boolean;
}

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

export interface OpsSnapshot {
  timestamp: string;
  gateway: GatewayMetricsSummary;
  processor: ProcessorMetricsSnapshot;
  activeAlerts: CriticalAlert[];
  digitalTwins: VehicleDigitalTwin[];
}

export interface SimulatorStatus {
  activeVehicles: number;
  totalFleetSize: number;
  workerCount: number;
  spikeMode: boolean;
  spikeEndsAt: string | null;
  targetRatePerSecond: number;
}

export interface MetricsPoint {
  label: string;
  ingestedPerSecond: number;
  processedPerSecond: number;
  totalLag: number;
}
