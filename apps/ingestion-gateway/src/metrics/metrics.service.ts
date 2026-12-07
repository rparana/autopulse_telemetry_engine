import { Injectable } from '@nestjs/common';

export interface IngestionMetricsSnapshot {
  ingestedPerSecond: number;
  totalReceived: number;
  totalAccepted: number;
  totalRejected: number;
}

@Injectable()
export class MetricsService {
  private readonly windowMs = 1000;
  private readonly acceptedTimestamps: number[] = [];
  private totalReceived = 0;
  private totalAccepted = 0;
  private totalRejected = 0;

  recordAccepted(now: number = Date.now()): void {
    this.totalReceived += 1;
    this.totalAccepted += 1;
    this.acceptedTimestamps.push(now);
    this.pruneExpired(now);
  }

  recordRejected(): void {
    this.totalReceived += 1;
    this.totalRejected += 1;
  }

  getSnapshot(now: number = Date.now()): IngestionMetricsSnapshot {
    this.pruneExpired(now);
    return {
      ingestedPerSecond: this.acceptedTimestamps.length,
      totalReceived: this.totalReceived,
      totalAccepted: this.totalAccepted,
      totalRejected: this.totalRejected,
    };
  }

  private pruneExpired(now: number): void {
    const cutoff = now - this.windowMs;
    while (
      this.acceptedTimestamps.length > 0 &&
      this.acceptedTimestamps[0]! < cutoff
    ) {
      this.acceptedTimestamps.shift();
    }
  }
}
