import cors from '@fastify/cors';
import Fastify from 'fastify';
import { SimulatorCoordinator } from './simulator-coordinator.js';

async function bootstrap(): Promise<void> {
  const coordinator = new SimulatorCoordinator();
  coordinator.start();

  const app = Fastify({ logger: true });
  await app.register(cors, { origin: true });

  app.post('/simulate/accident', async (_request, reply) => {
    try {
      const outcome = await coordinator.triggerAccident();
      return reply.code(200).send({
        status: 'accident_triggered',
        ...outcome,
      });
    } catch (error) {
      return reply.code(409).send({
        status: 'error',
        message: error instanceof Error ? error.message : String(error),
      });
    }
  });

  app.post('/simulate/overheat', async (_request, reply) => {
    try {
      const outcome = await coordinator.triggerOverheat();
      return reply.code(200).send({
        status: 'overheat_triggered',
        engineTemp: 122,
        ...outcome,
      });
    } catch (error) {
      return reply.code(409).send({
        status: 'error',
        message: error instanceof Error ? error.message : String(error),
      });
    }
  });

  app.post('/simulate/spike', async (_request, reply) => {
    const status = coordinator.activateSpikeMode();
    return reply.code(202).send({
      status: 'spike_activated',
      durationSeconds: 30,
      ...status,
    });
  });

  app.get('/status', async () => {
    return coordinator.getStatus();
  });

  const shutdown = async (signal: string) => {
    app.log.info(`Received ${signal}, shutting down fleet-simulator...`);
    await coordinator.shutdown();
    await app.close();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));

  const port = Number(process.env.SIMULATOR_PORT ?? process.env.PORT ?? 3005);
  await app.listen({ port, host: '0.0.0.0' });
}

void bootstrap();
