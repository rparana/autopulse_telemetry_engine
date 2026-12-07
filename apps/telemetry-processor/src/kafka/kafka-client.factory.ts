import { Kafka } from 'kafkajs';

export function createKafkaClient(clientIdSuffix: string): Kafka {
  const brokers = (process.env.KAFKA_BROKERS ?? 'localhost:29092')
    .split(',')
    .map((broker) => broker.trim())
    .filter(Boolean);

  const baseClientId =
    process.env.KAFKA_CLIENT_ID ?? 'autopulse-telemetry-processor';

  return new Kafka({
    clientId: `${baseClientId}-${clientIdSuffix}`,
    brokers,
  });
}
