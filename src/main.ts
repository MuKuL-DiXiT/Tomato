import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { createContainer } from './container.js';
import { migrate } from './db/migrate.js';
import { seed } from './db/seed.js';

const config = loadConfig();
const container = createContainer(config);
const { logger } = container;

if (config.MIGRATE_ON_START) await migrate(container.database.pool, logger);
await seed(container, config);
if (config.EVAL_HOOKS_ENABLED) {
  logger.warn('EVAL_HOOKS_ENABLED is on: anyone who can reach this server can mint tokens');
}

const stopWorker = config.PROCESS_ROLE === 'api' ? null : await container.dispatch.startWorker();
const app = await buildApp(container, { serveApi: config.PROCESS_ROLE !== 'worker' });
await app.listen({ host: config.HOST, port: config.PORT });
logger.info({ role: config.PROCESS_ROLE }, 'tomato started');

let stopping = false;
async function shutdown(signal: string): Promise<void> {
  if (stopping) return;
  stopping = true;
  logger.info({ signal }, 'shutting down');
  setTimeout(() => process.exit(1), 25_000).unref();
  await app.close();
  await stopWorker?.();
  await container.close();
  process.exit(0);
}
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => void shutdown(signal));
}
