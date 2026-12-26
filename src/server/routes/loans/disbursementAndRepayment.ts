import type { Router } from 'express';
import { registerLoanDisbursementRoutes } from './disbursement.ts';
import { registerLoanRepaymentAndRescheduleRoutes } from './repaymentsAndReschedule.ts';

export function registerLoanDisbursementAndRepaymentRoutes(apiRouter: Router): void {
  // Qard Hasan Disbursement, Installment Repayments & Rescheduling
  registerLoanDisbursementRoutes(apiRouter);
  registerLoanRepaymentAndRescheduleRoutes(apiRouter);
}
