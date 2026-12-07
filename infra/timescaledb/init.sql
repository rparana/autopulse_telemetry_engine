CREATE EXTENSION IF NOT EXISTS timescaledb;

CREATE TABLE IF NOT EXISTS telemetry_events (
  time TIMESTAMPTZ NOT NULL,
  vin VARCHAR(17) NOT NULL,
  speed DOUBLE PRECISION NOT NULL,
  rpm DOUBLE PRECISION NOT NULL,
  engine_temp DOUBLE PRECISION NOT NULL,
  fuel_level DOUBLE PRECISION NOT NULL,
  airbag_deployed BOOLEAN NOT NULL DEFAULT FALSE,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL
);

SELECT create_hypertable('telemetry_events', 'time', if_not_exists => TRUE);

CREATE INDEX IF NOT EXISTS idx_telemetry_events_vin_time
  ON telemetry_events (vin, time DESC);
