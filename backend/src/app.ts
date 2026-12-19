import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import mongoSanitize from 'express-mongo-sanitize';
import { env, isProd } from './config/env';
import { errorHandler, limiter } from './middleware';
import { api } from './routes';
import { AppError, clientUrls } from './utils';

export function createApp() {
  const app = express();
  app.set('trust proxy', env.TRUST_PROXY);
  app.disable('x-powered-by');
  // In production everything is served over HTTPS: a plain-HTTP request is sent to the secure address first.
  if (isProd) {
    app.use((req, res, next) => (req.secure || /^(localhost|127\.0\.0\.1)/.test(req.hostname) ? next() : res.redirect(308, `https://${req.hostname}${req.originalUrl}`)));
  }
  app.use(helmet());
  app.use(
    cors({
      origin: (origin, cb) => cb(null, !origin || clientUrls.includes(origin)),
      credentials: true,
      exposedHeaders: ['Content-Disposition', 'X-Event-Session'],
    }),
  );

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
