import type { Router } from 'express';
import { registerLoanApplicationAndReviewRoutes } from './loans/applicationAndReview.ts';
import { registerLoanVotingAndSignOffRoutes } from './loans/votingAndSignOff.ts';
import { registerLoanDisbursementAndRepaymentRoutes } from './loans/disbursementAndRepayment.ts';

export function registerLoanRoutes(apiRouter: Router): void {
  // 4. Qard Hasan Loans, Eligibility, Member Voting, Disbursement & Repayments
  registerLoanApplicationAndReviewRoutes(apiRouter);
  registerLoanVotingAndSignOffRoutes(apiRouter);
  registerLoanDisbursementAndRepaymentRoutes(apiRouter);
}
