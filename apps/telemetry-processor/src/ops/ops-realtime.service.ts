import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import type { Server as HttpServer } from 'node:http';
import {
  TELEMETRY_CHANNELS,
  type CriticalAlert,
  type VehicleDigitalTwin,
} from '@autopulse/shared';
import type { Redis } from 'ioredis';
import { Server as SocketIOServer } from 'socket.io';
import {
  MetricsService,
  type ProcessorMetricsSnapshot,
} from '../metrics/metrics.service.js';
import { RedisService } from '../redis/redis.service.js';

export interface GatewayMetricsSummary {
  ingestedPerSecond: number;
  totalReceived: number;
  totalAccepted: number;
  totalRejected: number;
  online: boolean;
}

export interface OpsSnapshot {
  timestamp: string;
  gateway: GatewayMetricsSummary;
  processor: ProcessorMetricsSnapshot;
  activeAlerts: CriticalAlert[];
  digitalTwins: VehicleDigitalTwin[];
}

@Injectable()
export class OpsRealtimeService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OpsRealtimeService.name);
  private readonly gatewayUrl =
    process.env.INGESTION_GATEWAY_URL ?? 'http://localhost:3001';

  private io: SocketIOServer | null = null;
  private subscriber: Redis | null = null;
  private pollTimer: NodeJS.Timeout | null = null;

  constructor(
    private readonly redisService: RedisService,
    private readonly metricsService: MetricsService,
  ) {}

  attachToHttpServer(httpServer: HttpServer): void {
    if (this.io) {
      return;
    }

    this.io = new SocketIOServer(httpServer, {
      cors: { origin: true },
      path: '/socket.io',
    });

    this.io.on('connection', async (socket) => {
      this.logger.log(`Ops Dashboard client connected (${socket.id})`);
      try {
        const snapshot = await this.buildSnapshot();
        socket.emit('ops:snapshot', snapshot);
      } catch (err) {
        this.logger.warn(
          `Failed to send initial snapshot to ${socket.id}: ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
      }
    });
  }

  async onModuleInit(): Promise<void> {
    this.subscriber = this.redisService.createSubscriber();
    this.subscriber.on('error', (err) => {
      this.logger.warn(`Redis subscriber error: ${err.message}`);
    });
    if (this.subscriber.status === 'wait') {
      await this.subscriber.connect();
    }

    await this.subscriber.subscribe(TELEMETRY_CHANNELS.REDIS_ALERTS_CHANNEL);
    this.subscriber.on('message', (channel, message) => {
      if (channel !== TELEMETRY_CHANNELS.REDIS_ALERTS_CHANNEL) {
        return;
      }
      try {
        const alert = JSON.parse(message) as CriticalAlert;
        this.io?.emit('alert:critical', alert);
      } catch (err) {
        this.logger.warn(
          `Failed to parse alert from Redis Pub/Sub: ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
      }
    });

    this.pollTimer = setInterval(() => {
      void this.broadcastSnapshot();
    }, 1000);
    this.pollTimer.unref();

    this.logger.log('OpsRealtimeService subscribed to Redis alerts:critical');
  }

  async buildSnapshot(): Promise<OpsSnapshot> {
    const [gateway, processor, activeAlerts, digitalTwins] = await Promise.all([
      this.fetchGatewayMetrics(),
      this.metricsService.getSnapshot(),
      this.redisService.getActiveAlerts(),
      this.redisService.getDigitalTwins(500),
    ]);

    return {
      timestamp: new Date().toISOString(),
      gateway,
      processor,
      activeAlerts,
      digitalTwins,
    };
  }

  async dispatchRescue(vin: string): Promise<{ dispatched: boolean; vin: string }> {
    const dispatched = await this.redisService.dispatchRescue(vin);
    if (dispatched) {
      this.io?.emit('alert:dispatched', { vin });
    }
    return { dispatched, vin };
  }

  async onModuleDestroy(): Promise<void> {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    if (this.subscriber) {
      await this.subscriber.quit();
      this.subscriber = null;
    }
    if (this.io) {
      await this.io.close();
      this.io = null;
    }
    this.logger.log('OpsRealtimeService closed cleanly');
  }

  private async broadcastSnapshot(): Promise<void> {
    if (!this.io || this.io.engine.clientsCount === 0) {
      return;
    }

    try {
      const snapshot = await this.buildSnapshot();
      this.io.emit('ops:snapshot', snapshot);
    } catch (err) {
      this.logger.warn(
        `Failed to broadcast ops snapshot: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }
  }

  private async fetchGatewayMetrics(): Promise<GatewayMetricsSummary> {
    try {
      const res = await fetch(`${this.gatewayUrl}/metrics`, {
        signal: AbortSignal.timeout(800),
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = (await res.json()) as Omit<GatewayMetricsSummary, 'online'>;
      return { ...data, online: true };
    } catch {
      return {
        ingestedPerSecond: 0,
        totalReceived: 0,
        totalAccepted: 0,
        totalRejected: 0,
        online: false,
      };
    }
  }
}
