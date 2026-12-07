import {
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  Optional,
} from '@nestjs/common';
import type { TelemetryPayload } from '@autopulse/shared';
import { Pool } from 'pg';

@Injectable()
export class PostgresService implements OnModuleDestroy {
  private readonly logger = new Logger(PostgresService.name);
  private readonly pool: Pool;

  constructor(
    @Optional() @Inject('PG_POOL_OVERRIDE') poolOverride?: Pool,
  ) {
    this.pool =
      poolOverride ??
      new Pool({
        connectionString:
          process.env.DATABASE_URL ??
          'postgresql://autopulse:autopulse_secret@localhost:5432/autopulse_telemetry',
        max: 10,
      });
  }

  async bulkInsertTelemetry(events: TelemetryPayload[]): Promise<void> {
    if (events.length === 0) {
      return;
    }

    const eventIds: string[] = [];
    const times: Date[] = [];
    const vins: string[] = [];
    const speeds: number[] = [];
    const rpms: number[] = [];
    const engineTemps: number[] = [];
    const fuelLevels: number[] = [];
    const airbagDeployedFlags: boolean[] = [];
    const lats: number[] = [];
    const lngs: number[] = [];

    for (const event of events) {
      eventIds.push(event.eventId);
      times.push(
        typeof event.timestamp === 'number'
          ? new Date(event.timestamp)
          : new Date(event.timestamp),
      );
      vins.push(event.vin);
      speeds.push(event.speed);
      rpms.push(event.rpm);
      engineTemps.push(event.engineTemp);
      fuelLevels.push(event.fuelLevel);
      airbagDeployedFlags.push(event.airbagDeployed);
      lats.push(event.gps.lat);
      lngs.push(event.gps.lng);
    }

    const sql = `
      INSERT INTO telemetry_history (
        event_id, time, vin, speed, rpm, engine_temp, fuel_level, airbag_deployed, lat, lng
      )
      SELECT * FROM UNNEST(
        $1::uuid[],
        $2::timestamptz[],
        $3::varchar[],
        $4::double precision[],
        $5::double precision[],
        $6::double precision[],
        $7::double precision[],
        $8::boolean[],
        $9::double precision[],
        $10::double precision[]
      )
      ON CONFLICT (event_id, time) DO NOTHING
    `;

    await this.pool.query(sql, [
      eventIds,
      times,
      vins,
      speeds,
      rpms,
      engineTemps,
      fuelLevels,
      airbagDeployedFlags,
      lats,
      lngs,
    ]);
  }

  async ping(): Promise<boolean> {
    try {
      await this.pool.query('SELECT 1');
      return true;
    } catch {
      return false;
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
    this.logger.log('PostgreSQL pool closed cleanly');
  }
}
