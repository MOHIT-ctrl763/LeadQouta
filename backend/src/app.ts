import express, { type Express } from 'express';
import { errorHandler, notFoundHandler } from './middleware/error.middleware.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import { authService, type AuthService } from './modules/auth/auth.service.js';

export interface CreateAppOptions {
  authService?: AuthService;
}

export function createApp(options: CreateAppOptions = {}): Express {
  const app = express();

  app.disable('x-powered-by');
  app.use(express.json({ limit: '16kb' }));

  app.get('/api/health', (_req, res) => {
    res.status(200).json({
      status: 'ok',
      service: 'express-prisma-auth-backend',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
    });
  });

  app.use('/api/auth', createAuthRouter(options.authService ?? authService));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
