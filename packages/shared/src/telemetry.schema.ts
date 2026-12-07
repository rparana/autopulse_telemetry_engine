import { z } from 'zod';

/**
 * Geographic coordinates reported by the vehicle's GPS module.
 */
export const GpsCoordinatesSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

export interface GpsCoordinates {
  lat: number;
  lng: number;
}

/**
 * Raw vehicle telemetry payload published over MQTT and streamed through Kafka.
 */
export const TelemetryPayloadSchema = z.object({
  eventId: z.string().uuid('eventId must be a valid UUID v4'),
  vin: z
    .string()
    .trim()
    .length(17, 'VIN must be exactly 17 characters'),
  timestamp: z.union([
    z.string().datetime({ offset: true }),
    z.number().int().nonnegative(),
  ]),
  speed: z.number().min(0).max(400),
  rpm: z.number().min(0).max(15000),
  engineTemp: z.number().min(-50).max(250),
  fuelLevel: z.number().min(0).max(100),
  airbagDeployed: z.boolean(),
  gps: GpsCoordinatesSchema,
});

export interface TelemetryPayload {
  eventId: string;
  vin: string;
  timestamp: string | number;
  speed: number;
  rpm: number;
  engineTemp: number;
  fuelLevel: number;
  airbagDeployed: boolean;
  gps: GpsCoordinates;
}

/**
 * Latest known state of a vehicle stored in Redis (Digital Twin).
 */
export interface VehicleDigitalTwin extends TelemetryPayload {
  updatedAt: string;
  status: 'NORMAL' | 'WARNING' | 'CRITICAL';
}

/**
 * Real-time alert emitted via Redis Pub/Sub when critical thresholds are breached.
 */
export const TelemetryAlertSchema = z.object({
  vin: z.string().trim().length(17),
  type: z.enum(['AIRBAG_DEPLOYED', 'ENGINE_OVERHEAT', 'LOW_FUEL', 'OVERSPEED']),
  severity: z.enum(['WARNING', 'CRITICAL']),
  message: z.string().min(1),
  timestamp: z.string().datetime({ offset: true }),
  payload: TelemetryPayloadSchema,
});

export type TelemetryAlert = z.infer<typeof TelemetryAlertSchema>;

/**
 * Shared messaging topics, Kafka topics, and Redis key/channel conventions.
 */
export const TELEMETRY_CHANNELS = {
  MQTT_INGESTION_TOPIC: 'vehicles/+/telemetry',
  KAFKA_RAW_TOPIC: 'vehicle-telemetry-raw',
  KAFKA_DLQ_TOPIC: 'vehicle-telemetry-dlq',
  REDIS_TWIN_PREFIX: 'vehicle:twin:',
  REDIS_ALERTS_CHANNEL: 'telemetry:alerts',
} as const;

/**
 * Validates and parses an unknown input into a strongly-typed TelemetryPayload.
 */
export function parseTelemetryPayload(input: unknown): TelemetryPayload {
  return TelemetryPayloadSchema.parse(input);
}
