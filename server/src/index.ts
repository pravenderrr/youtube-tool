import cors from 'cors';
import express from 'express';
import { env } from './config/env.js';
import { errorHandler, notFoundHandler } from './middleware/errorMiddleware.js';
import v1Router from './routes/v1/index.js';
import { downloadService } from './services/downloadService.js';
import { logger } from './utils/logger.js';

const app = express();

app.use(
  cors({
    origin: env.CLIENT_ORIGIN,
    credentials: true,
  })
);
app.use(express.json({ limit: '2mb' }));

app.use('/api/v1', v1Router);

app.use(notFoundHandler);
app.use(errorHandler);

const server = app.listen(env.PORT, () => {
  logger.info('Server', `YouTube Tool API running on http://localhost:${env.PORT}`);
  logger.info('Server', `Downloads directory: ${env.DOWNLOAD_DIR}`);
});

function gracefulShutdown(signal: string): void {
  logger.info('Server', `Received ${signal}. Shutting down active downloads and HTTP server...`);
  downloadService.shutdown();
  server.close(() => {
    logger.info('Server', 'HTTP server closed cleanly.');
    process.exit(0);
  });
  setTimeout(() => {
    logger.warn('Server', 'Force exiting after shutdown timeout.');
    process.exit(1);
  }, 5000).unref();
}

process.once('SIGINT', () => gracefulShutdown('SIGINT'));
process.once('SIGTERM', () => gracefulShutdown('SIGTERM'));
