import type { Router } from 'express';
import { registerMembersAndCommitteesRoutes } from './admin-governance/membersAndCommittees.ts';
import { registerRegistrationsAndRolesRoutes } from './admin-governance/registrationsAndRoles.ts';
import { registerSettingsAndIntegrationsRoutes } from './admin-governance/settingsAndIntegrations.ts';

export function registerAdminGovernanceRoutes(apiRouter: Router): void {
  // 6. Admin Governance, RBAC, Fund Settings, Audit Logs & Automated Reports
  registerMembersAndCommitteesRoutes(apiRouter);
  registerRegistrationsAndRolesRoutes(apiRouter);
  registerSettingsAndIntegrationsRoutes(apiRouter);
}
