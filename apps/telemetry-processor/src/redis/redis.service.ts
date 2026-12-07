import {
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import {
  TELEMETRY_CHANNELS,
  type CriticalAlert,
  type VehicleDigitalTwin,
} from '@autopulse/shared';
import { Redis } from 'ioredis';

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private readonly client: Redis;

  constructor(
    @Optional() @Inject('REDIS_CLIENT_OVERRIDE') clientOverride?: Redis,
  ) {
    this.client =
      clientOverride ??
      new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379', {
        maxRetriesPerRequest: 3,
        lazyConnect: true,
      });

    if (!clientOverride) {
      this.client.on('error', (err) => {
        this.logger.warn(`Redis client error: ${err.message}`);
      });
    }
  }

  async onModuleInit(): Promise<void> {
    if (this.client.status === 'wait') {
      await this.client.connect();
    }
    this.logger.log('Redis client connected');
  }

  async acquireIdempotencyLock(
    eventId: string,
    ttlSeconds = 86400,
  ): Promise<boolean> {
    const key = `${TELEMETRY_CHANNELS.REDIS_IDEMPOTENCY_PREFIX}${eventId}`;
    const result = await this.client.set(key, '1', 'EX', ttlSeconds, 'NX');
    return result === 'OK';
  }

  async publishCriticalAlert(alert: CriticalAlert): Promise<void> {
    const serialized = JSON.stringify(alert);
    const pipeline = this.client.pipeline();
    pipeline.hset(
      TELEMETRY_CHANNELS.REDIS_ACTIVE_ALERTS_KEY,
      alert.vin,
      serialized,
    );
    pipeline.publish(TELEMETRY_CHANNELS.REDIS_ALERTS_CHANNEL, serialized);
    await pipeline.exec();
  }

  async updateDigitalTwinsBatch(twins: VehicleDigitalTwin[]): Promise<void> {
    if (twins.length === 0) {
      return;
    }

    const latestByVin = new Map<string, VehicleDigitalTwin>();
    for (const twin of twins) {
      latestByVin.set(twin.vin, twin);
    }

    const pipeline = this.client.pipeline();
    for (const [vin, twin] of latestByVin.entries()) {
      pipeline.set(
        `${TELEMETRY_CHANNELS.REDIS_TWIN_PREFIX}${vin}`,
        JSON.stringify(twin),
      );
    }
    await pipeline.exec();
  }

  async ping(): Promise<boolean> {
    try {
      const res = await this.client.ping();
      return res === 'PONG';
    } catch {
      return false;
    }
  }

  createSubscriber(): Redis {
    return this.client.duplicate({ lazyConnect: true });
  }

  async getActiveAlerts(): Promise<CriticalAlert[]> {
    const entries = await this.client.hgetall(
      TELEMETRY_CHANNELS.REDIS_ACTIVE_ALERTS_KEY,
    );
    const alerts: CriticalAlert[] = [];
    for (const raw of Object.values(entries)) {
      try {
        alerts.push(JSON.parse(raw) as CriticalAlert);
      } catch {
        // Ignore malformed entry
      }
    }
    return alerts.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  }

  async dispatchRescue(vin: string): Promise<boolean> {
    const removed = await this.client.hdel(
      TELEMETRY_CHANNELS.REDIS_ACTIVE_ALERTS_KEY,
      vin,
    );
    return removed > 0;
  }

  async getDigitalTwins(limit = 500): Promise<VehicleDigitalTwin[]> {
    const keys: string[] = [];
    let cursor = '0';
    do {
      const [nextCursor, batch] = await this.client.scan(
        cursor,
        'MATCH',
        `${TELEMETRY_CHANNELS.REDIS_TWIN_PREFIX}*`,
        'COUNT',
        200,
      );
      cursor = nextCursor;
      for (const key of batch) {
        keys.push(key);
        if (keys.length >= limit) {
          break;
        }
      }
    } while (cursor !== '0' && keys.length < limit);

    if (keys.length === 0) {
      return [];
    }

    const values = await this.client.mget(keys);
    const twins: VehicleDigitalTwin[] = [];
    for (const raw of values) {
      if (!raw) continue;
      try {
        twins.push(JSON.parse(raw) as VehicleDigitalTwin);
      } catch {
        // Ignore malformed entry
      }
    }

    return twins.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async onModuleDestroy(): Promise<void> {
    await this.client.quit();
    this.logger.log('Redis client disconnected cleanly');
  }
}
