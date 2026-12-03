import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import mongoSanitize from 'express-mongo-sanitize';
import { env } from './config/env';
import { errorHandler, limiter } from './middleware';
import { api } from './routes';
import { AppError, clientUrls } from './utils';
import { paymentWebhook } from './webhooks/payments';

export function createApp() {
  const app = express();
  app.set('trust proxy', env.TRUST_PROXY);
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(
    cors({
      origin: (origin, cb) => cb(null, !origin || clientUrls.includes(origin)),
      credentials: true,
      exposedHeaders: ['Content-Disposition'],
    }),
  );

  // Signature verification needs the exact bytes, so this precedes express.json().
  app.post('/api/payments/webhook', express.raw({ type: '*/*', limit: '1mb' }), paymentWebhook);

  app.use('/api', limiter(1000));
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());
  app.use(mongoSanitize());
  app.use('/api', (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.use('/api', api);
  app.use((_req, _res, next) => next(new AppError(404, 'Route not found', 'NOT_FOUND')));
  app.use(errorHandler);
  return app;
}
