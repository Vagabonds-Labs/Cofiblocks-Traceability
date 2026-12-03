import 'express-async-errors';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';

import healthRoute from './routes/health';
import usersRoute from './routes/users';
import notificationsRoute from './routes/notifications';
import authRoute from './routes/auth';
import adminRoute from './routes/admin';
import configRoute from './routes/config';
import organizationsRoute from './routes/organizations';
import integrationsRoute from './routes/integrations';
import walletRoute from './routes/wallet';
import batchesRoute from './routes/batches';
import deliveriesRoute from './routes/deliveries';
import { requestId } from './middleware/requestId';
import { withLogger } from './middleware/logger';

/**
 * The Express app with every API route, without the error handler: the
 * Telegram bot webhook (see `index.ts`) is mounted after the routes and before
 * the error handler. Tests build it with `createApp()` and add the handler.
 */
export function createApp() {
  const app = express();
  // Middleware
  app.use(requestId);
  app.use(withLogger);

  // Frontend origins. `FRONTEND_URL` adds each environment's origin (staging).
  const allowedOrigins = [
    "http://localhost:3000",
    ...(process.env.FRONTEND_URL ? [process.env.FRONTEND_URL] : []),
  ];

  function isAllowedPreviewOrigin(origin: string) {
    return origin.endsWith(".vercel.app");
  }

  const isProduction = process.env.NODE_ENV === 'production';

  app.use(
    cors({
      origin: (origin, callback) => {
        // Allow server-to-server / curl / webhooks
        if (!origin) return callback(null, true);

        // Always allow explicit trusted origins
        if (allowedOrigins.includes(origin)) {
          return callback(null, true);
        }

        // Allow ALL Vercel preview URLs in non-prod
        if (!isProduction && isAllowedPreviewOrigin(origin)) {
          return callback(null, true);
        }

        return callback(new Error(`CORS blocked origin: ${origin}`));
      },
      credentials: true,
    })
  );

  app.options("*", cors());

  // Integration webhooks are authenticated with an HMAC of the exact body, so
  // keep the raw bytes for them.
  app.use(
    express.json({
      verify: (req, _res, buf) => {
        if ((req as express.Request).originalUrl?.startsWith('/api/integrations/')) {
          (req as express.Request).rawBody = Buffer.from(buf);
        }
      },
    })
  );
  app.use(cookieParser());

  app.use((req, res, next) => {
    req.log.info("******************* Incoming request *******************");
    req.log.info("Request for: " + req.method + " " + req.url);

    res.on("finish", () => {
      if (res.statusCode >= 200 && res.statusCode < 300) {
        req.log.info(`Response Status: ${res.statusCode}`);
      }
      req.log.info("******************* Request completed *******************");
    });

    next();
  });


  // APIs
  app.use("/api/health", healthRoute);
  app.use("/api/users", usersRoute);
  app.use("/api/notifications", notificationsRoute);
  app.use("/api/auth", authRoute);
  app.use("/api/admin", adminRoute);
  app.use("/api/config", configRoute);
  app.use("/api/organizations", organizationsRoute);
  app.use("/api/integrations", integrationsRoute);
  app.use("/api/wallet", walletRoute);
  app.use("/api/batches", batchesRoute);
  app.use("/api/deliveries", deliveriesRoute);

  return app;
}
