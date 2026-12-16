import cors from 'cors';
import express from 'express';
import { env } from './config/env.js';
import { errorHandler, notFoundHandler } from './middleware/errorMiddleware.js';
import v1Router from './routes/v1/index.js';
import { logger } from './utils/logger.js';

const app = express();

const allowedOrigins = new Set([
  env.CLIENT_ORIGIN,
  'http://localhost:5173',
  'https://youtube-tool-av7.pages.dev',
]);

app.use(
  cors({
    origin: (origin, callback) => {
      if (
        !origin ||
        allowedOrigins.has(origin) ||
        origin.endsWith('.youtube-tool-av7.pages.dev')
      ) {
        callback(null, true);
      } else {
        callback(new Error(`CORS blocked for origin: ${origin}`));
      }
    },
    credentials: true,
  })
);
app.use(express.json({ limit: '2mb' }));

app.use('/api/v1', v1Router);

app.use(notFoundHandler);
app.use(errorHandler);

app.listen(env.PORT, () => {
  logger.info('Server', `YouTube Tool API running on http://localhost:${env.PORT}`);
  logger.info('Server', `Downloads directory: ${env.DOWNLOAD_DIR}`);
});
