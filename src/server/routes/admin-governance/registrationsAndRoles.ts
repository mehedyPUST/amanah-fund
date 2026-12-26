import type { Router } from 'express';
import { registerOnboardingAndPhonesRoutes } from './onboardingAndPhones.ts';
import { registerMemberLifecycleRoutes } from './memberLifecycle.ts';

export function registerRegistrationsAndRolesRoutes(apiRouter: Router): void {
  // Pending Onboarding, Pre-Approved Phones & Member Lifecycle Management
  registerOnboardingAndPhonesRoutes(apiRouter);
  registerMemberLifecycleRoutes(apiRouter);
}
