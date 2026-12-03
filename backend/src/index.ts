import 'dotenv/config';

import { createApp } from './app';
import { startTelegramBot } from './bot';
import { startIntegrationWorker } from './services/app/IntegrationWorker';
import { errorHandlerMiddleware } from './middleware/errorHandler';
import { logger } from './lib/logger';

const app = createApp();
const PORT = process.env.PORT || 4000;

async function main() {
  // The bot webhook is registered before the error handler.
  await startTelegramBot(app);

  // Error handling middleware (must be last)
  app.use(errorHandlerMiddleware);

  startIntegrationWorker();

  app.listen(PORT, () => {
    console.log(`🚀 Server running on http://localhost:${PORT}`);
  });
}

main().catch((error) => {
  logger.fatal({ error }, 'Server failed to start');
  process.exit(1);
});
