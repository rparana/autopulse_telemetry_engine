import {
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { TELEMETRY_CHANNELS, type TelemetryPayload } from '@autopulse/shared';
import {
  CompressionTypes,
  Kafka,
  type Message,
  type Producer,
} from 'kafkajs';

const MAX_BATCH_SIZE = 100;
const FLUSH_INTERVAL_MS = 50;

@Injectable()
export class KafkaProducerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(KafkaProducerService.name);
  private readonly topic =
    process.env.KAFKA_RAW_TOPIC ?? TELEMETRY_CHANNELS.KAFKA_RAW_TOPIC;
  private producer: Producer;
  private buffer: Message[] = [];
  private flushTimer: NodeJS.Timeout | null = null;
  private isFlushing = false;

  constructor(
    @Optional() @Inject('KAFKA_PRODUCER_OVERRIDE') producerOverride?: Producer,
  ) {
    if (producerOverride) {
      this.producer = producerOverride;
      return;
    }

    const brokers = (process.env.KAFKA_BROKERS ?? 'localhost:29092')
      .split(',')
      .map((broker) => broker.trim())
      .filter(Boolean);

    const kafka = new Kafka({
      clientId: process.env.KAFKA_CLIENT_ID ?? 'autopulse-ingestion-gateway',
      brokers,
    });

    this.producer = kafka.producer({
      allowAutoTopicCreation: true,
    });
  }

  async onModuleInit(): Promise<void> {
    await this.producer.connect();
    this.flushTimer = setInterval(() => {
      void this.flush();
    }, FLUSH_INTERVAL_MS);
    this.flushTimer.unref();
    this.logger.log(`Kafka producer connected (topic: ${this.topic})`);
  }

  enqueue(payload: TelemetryPayload): void {
    this.buffer.push({
      key: payload.vin,
      value: JSON.stringify(payload),
    });

    if (this.buffer.length >= MAX_BATCH_SIZE) {
      void this.flush();
    }
  }

  async flush(): Promise<void> {
    if (this.isFlushing || this.buffer.length === 0) {
      return;
    }

    this.isFlushing = true;
    const batch = this.buffer;
    this.buffer = [];

    try {
      await this.producer.send({
        topic: this.topic,
        acks: 1,
        compression: CompressionTypes.GZIP,
        messages: batch,
      });
    } catch (error) {
      this.logger.error(
        `Failed to publish batch of ${batch.length} telemetry events to Kafka`,
        error instanceof Error ? error.stack : String(error),
      );
    } finally {
      this.isFlushing = false;
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
      this.flushTimer = null;
    }

    while (this.isFlushing) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }

    await this.flush();
    await this.producer.disconnect();
    this.logger.log('Kafka producer disconnected cleanly');
  }
}
