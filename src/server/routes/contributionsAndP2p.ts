import type { Router } from 'express';
import { registerP2pAssignmentRoutes } from './contributions-and-p2p/p2pAssignments.ts';
import { registerContributionRoutes } from './contributions-and-p2p/contributions.ts';

export function registerContributionsAndP2pRoutes(apiRouter: Router): void {
  // 3. Monthly Contributions & P2P Payment Assignments
  registerP2pAssignmentRoutes(apiRouter);
  registerContributionRoutes(apiRouter);
}
