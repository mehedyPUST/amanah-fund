import type { Router } from 'express';
import { registerLoginAndRecoveryRoutes } from './auth-and-profile/loginAndRecovery.ts';
import { registerUploadsAndPublicRoutes } from './auth-and-profile/uploadsAndPublic.ts';
import { registerSignUpAndSessionRoutes } from './auth-and-profile/registerAndSession.ts';
import { registerProfileRoutes } from './auth-and-profile/profile.ts';

export function registerAuthAndProfileRoutes(apiRouter: Router): void {
  // 1. Authentication (JWT + HttpOnly Cookie), Uploads & Member Profile
  registerLoginAndRecoveryRoutes(apiRouter);
  registerUploadsAndPublicRoutes(apiRouter);
  registerSignUpAndSessionRoutes(apiRouter);
  registerProfileRoutes(apiRouter);
}
