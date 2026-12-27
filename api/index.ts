import type { IncomingMessage, ServerResponse } from 'node:http';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { createContainer } from '../src/container.js';
import { migrate } from '../src/db/migrate.js';
import { seed } from '../src/db/seed.js';

let appPromise: Promise<FastifyInstance> | null = null;

function getApp(): Promise<FastifyInstance> {
  if (!appPromise) {
    appPromise = (async () => {
      process.env['REDIS_URL'] ??= 'memory';
      if (!process.env['PAYMENT_MOCK_WEBHOOK_URL'] && process.env['VERCEL_URL']) {
        process.env['PAYMENT_MOCK_WEBHOOK_URL'] =
          `https://${process.env['VERCEL_URL']}/api/payments/webhook`;
      }
      const config = loadConfig();
      const container = createContainer(config);
      if (config.MIGRATE_ON_START) await migrate(container.database.pool, container.logger);
      await seed(container, config);
      await container.dispatch.startWorker();
      const app = await buildApp(container, { serveApi: true });
      await app.ready();
      return app;
    })().catch((err) => {
      appPromise = null;
      throw err;
    });
  }
  return appPromise;
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const app = await getApp();
  app.server.emit('request', req, res);
}
