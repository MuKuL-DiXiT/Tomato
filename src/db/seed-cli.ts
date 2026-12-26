import { loadConfig } from '../config.js';
import { createContainer } from '../container.js';
import { migrate } from './migrate.js';
import { seed } from './seed.js';

const config = loadConfig();
const container = createContainer(config);
await migrate(container.database.pool, container.logger);
await seed(container, config);
await container.close();
