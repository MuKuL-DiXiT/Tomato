import { loadConfig } from '../config.js';
import { createDatabase } from '../platform/db.js';
import { createLogger } from '../platform/logger.js';
import { migrate } from './migrate.js';

const config = loadConfig();
const logger = createLogger(config.LOG_LEVEL);
const database = createDatabase(config.DATABASE_URL, 2, logger);
await migrate(database.pool, logger);
await database.close();
