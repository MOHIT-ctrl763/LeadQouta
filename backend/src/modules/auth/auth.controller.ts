import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../utils/errors.js';
import { loginSchema } from './auth.schema.js';
import { authService, type AuthService } from './auth.service.js';

export function createAuthController(service: AuthService = authService) {
  return {
    async login(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const input = loginSchema.parse(req.body);
        const result = await service.login(input);
        res.status(200).json(result);
      } catch (error) {
        next(error);
      }
    },

    async me(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        if (!req.auth?.sub) {
          throw new AppError(401, 'Unauthorized', 'UNAUTHORIZED');
        }
        const user = await service.getCurrentUser(req.auth.sub);
        res.status(200).json({ user });
      } catch (error) {
        next(error);
      }
    },
  };
}
