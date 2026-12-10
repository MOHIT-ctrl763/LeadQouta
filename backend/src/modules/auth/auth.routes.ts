import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { createAuthController } from './auth.controller.js';
import { authService, type AuthService } from './auth.service.js';

export function createAuthRouter(service: AuthService = authService): Router {
  const router = Router();
  const controller = createAuthController(service);

  router.post('/login', controller.login);
  router.get('/me', requireAuth, controller.me);

  return router;
}
