CREATE EXTENSION IF NOT EXISTS timescaledb;

CREATE TABLE IF NOT EXISTS telemetry_history (
  event_id UUID NOT NULL,
  time TIMESTAMPTZ NOT NULL,
  vin VARCHAR(17) NOT NULL,
  speed DOUBLE PRECISION NOT NULL,
  rpm DOUBLE PRECISION NOT NULL,
  engine_temp DOUBLE PRECISION NOT NULL,
  fuel_level DOUBLE PRECISION NOT NULL,
  airbag_deployed BOOLEAN NOT NULL DEFAULT FALSE,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  PRIMARY KEY (event_id, time)
);

SELECT create_hypertable('telemetry_history', 'time', if_not_exists => TRUE);

CREATE INDEX IF NOT EXISTS idx_telemetry_history_vin_time
  ON telemetry_history (vin, time DESC);
