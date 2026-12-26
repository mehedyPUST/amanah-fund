import type { Router } from 'express';
import {
  DEFAULT_PROJECT_START_DATE,
  appendAuditLog,
  applyMonthlyContributionRateChange,
  assertStepUpTotp,
  broadcastRealtimeEvent,
  buildEmailTemplatePreview,
  checkImageKitHealth,
  computeContributionRateReviewStatus,
  computeEmailQueueStats,
  decryptSensitiveObject,
  deleteImageKitFilesBatch,
  encryptSensitiveObject,
  formatBillingMonth,
  fs,
  getDhakaCurrentYearMonth,
  getEncryptionKeyStatus,
  getFirebaseVapidPublicKey,
  getGroqModel,
  getImageKitConfig,
  getImageKitEnvDiagnostics,
  getSmtpStatusSummary,
  getStorageDiagnostic,
  isAdminOnlyUser,
  isGroqConfigured,
  isImageKitUrl,
  isPushServerConfigured,
  isSmtpConfigured,
  isValidEmailSyntax,
  isValidEmailTemplateKey,
  isValidIsoDateYmd,
  isValidYearMonth,
  listImageKitFilesInFolder,
  loadDatabaseState,
  loadFundConfigOnly,
  mergeEmailTemplateCollections,
  normalizeContributionRateReviews,
  normalizeContributionScheduleEntries,
  path,
  processDueEmailQueue,
  queueEmailNotification,
  requireAuth,
  requireRole,
  resolveContributionReviewIntervalMonths,
  resolveMonthlyContributionTarget,
  retryAllFailedEmailQueueItems,
  retryEmailQueueItemNow,
  round2,
  sanitizeCentralAccountConfig,
  sanitizeMobileMemberOverviewIcons,
  sanitizeQueueItemForMonitor,
  sendEmail,
  shiftYearMonth,
  stripCrlf,
  updateDatabaseState,
  uploadRateLimiter,
  uploadToImageKit,
  validateAndDecodeUpload,
  type AuthenticatedRequest,
  type CentralAccountConfig,
  type ContributionRateReviewDecision,
  type ContributionRateReviewRecord,
  type FundConfig,
  type MediaSyncReport,
  type MobileMemberOverviewIconsConfig,
  type UploadDocumentCategory,
  type UserRegistrationDetails,
} from '../shared.ts';
import {
  UPLOADS_DIR,
  ALLOWED_LOCAL_UPLOAD_TYPES,
  normalizeMediaUrlKey,
  collectVaultMediaUrls,
  summarizeVaultMediaUrls,
  cleanupOrphanedMediaAssets,
} from '../mediaHelpers.ts';

export function registerSettingsAndIntegrationsRoutes(apiRouter: Router): void {
  apiRouter.patch(
    ['/admin/fund-config', '/admin/config'],
    requireAuth,
    requireRole(['admin']),
    async (req: AuthenticatedRequest, res) => {
      try {
        if (!(await assertStepUpTotp(req, res))) return;
        const viewer = req.authUser!;
        const body = req.body as Partial<
          Omit<FundConfig, 'mobileMemberOverviewIcons' | 'centralAccount'>
        > & {
          mobileMemberOverviewIcons?: MobileMemberOverviewIconsConfig | null;
          centralAccount?: CentralAccountConfig | null;
          monthlyContributionNote?: string;
        };

        const hasCentralAccountField = Object.prototype.hasOwnProperty.call(
          body,
          'centralAccount'
        );
        let validatedCentralAccount: CentralAccountConfig | null | undefined;
        if (hasCentralAccountField) {
          if (body.centralAccount !== null && typeof body.centralAccount !== 'object') {
            res.status(400).json({ error: 'Invalid central account configuration.' });
            return;
          }
          validatedCentralAccount = sanitizeCentralAccountConfig(body.centralAccount);
        }

        const hasMobileMemberIconsField = Object.prototype.hasOwnProperty.call(
          body,
          'mobileMemberOverviewIcons'
        );
        let validatedMobileMemberIcons: MobileMemberOverviewIconsConfig | null | undefined;
        if (hasMobileMemberIconsField) {
          if (body.mobileMemberOverviewIcons === null) {
            validatedMobileMemberIcons = null;
          } else {
            const cleanMemberIcons = sanitizeMobileMemberOverviewIcons(
              body.mobileMemberOverviewIcons,
              { allowManagerTiles: false }
            );
            if (!cleanMemberIcons) {
              res
                .status(400)
                .json({ error: 'Invalid mobile member overview icon configuration.' });
              return;
            }
            validatedMobileMemberIcons = cleanMemberIcons;
          }
        }

        const monthlyContributionAmount = Number(body.monthlyContributionAmount);
        const maxLoanAmount = Number(body.maxLoanAmount);
        const maxInstallmentMonths = Number(body.maxInstallmentMonths);
        const voteThresholdNumerator = Number(body.voteThresholdNumerator);
        const voteThresholdDenominator = Number(body.voteThresholdDenominator);

        if (
          body.monthlyContributionAmount !== undefined &&
          (!Number.isFinite(monthlyContributionAmount) || monthlyContributionAmount <= 0)
        ) {
          res.status(400).json({ error: 'Monthly savings amount must be greater than zero.' });
          return;
        }
        if (
          body.monthlyContributionEffectiveMonth !== undefined &&
          body.monthlyContributionEffectiveMonth !== '' &&
          !isValidYearMonth(body.monthlyContributionEffectiveMonth)
        ) {
          res.status(400).json({
            error: 'Monthly savings effective month must be a valid YYYY-MM month.',
          });
          return;
        }
        if (body.monthlyContributionSchedule !== undefined) {
          if (!Array.isArray(body.monthlyContributionSchedule)) {
            res.status(400).json({
              error: 'Monthly savings schedule must be an array.',
            });
            return;
          }
          for (const entry of body.monthlyContributionSchedule) {
            const entryAmt = Number(entry?.amount);
            if (
              !entry ||
              !isValidYearMonth(entry.effectiveFromMonth) ||
              !Number.isFinite(entryAmt) ||
              entryAmt <= 0
            ) {
              res.status(400).json({
                error: 'Each monthly savings schedule entry must include a valid YYYY-MM month and positive amount.',
              });
              return;
            }
          }
        }
        if (body.contributionReviewIntervalMonths !== undefined) {
          const interval = Number(body.contributionReviewIntervalMonths);
          if (!Number.isInteger(interval) || interval < 1 || interval > 24) {
            res.status(400).json({
              error: 'Savings review interval must be an integer between 1 and 24 months.',
            });
            return;
          }
        }
        if (
          body.maxLoanAmount !== undefined &&
          (!Number.isFinite(maxLoanAmount) || maxLoanAmount <= 0)
        ) {
          res.status(400).json({ error: 'Maximum loan amount must be greater than zero.' });
          return;
        }
        if (
          body.maxInstallmentMonths !== undefined &&
          (!Number.isInteger(maxInstallmentMonths) ||
            maxInstallmentMonths < 1 ||
            maxInstallmentMonths > 36)
        ) {
          res
            .status(400)
            .json({ error: 'Maximum installment months must be an integer between 1 and 36.' });
          return;
        }
        if (
          body.currency !== undefined &&
          !['BDT', 'USD', 'MYR', 'GBP'].includes(body.currency)
        ) {
          res.status(400).json({ error: 'Unsupported currency code.' });
          return;
        }
        if (body.projectStartDate !== undefined && !isValidIsoDateYmd(body.projectStartDate)) {
          res.status(400).json({ error: 'Project start date must be a valid YYYY-MM-DD date.' });
          return;
        }
        if (body.maturityDate !== undefined && !isValidIsoDateYmd(body.maturityDate)) {
          res.status(400).json({ error: 'Maturity date must be a valid YYYY-MM-DD date.' });
          return;
        }
        if (body.projectStartDate !== undefined || body.maturityDate !== undefined) {
          const currentCfg = await loadFundConfigOnly();
          const nextProjectStart = body.projectStartDate ?? (currentCfg.projectStartDate || DEFAULT_PROJECT_START_DATE);
          const nextMaturity = body.maturityDate ?? currentCfg.maturityDate;
          if (isValidIsoDateYmd(nextProjectStart) && isValidIsoDateYmd(nextMaturity) && nextProjectStart > nextMaturity) {
            res.status(400).json({
              error: 'Project start date cannot be later than the Halal maturity date.',
            });
            return;
          }
        }
        if (body.membershipIntakeDeadline !== undefined) {
          const parsedIntake = Date.parse(`${body.membershipIntakeDeadline}T00:00:00Z`);
          if (
            !/^\d{4}-\d{2}-\d{2}$/.test(body.membershipIntakeDeadline) ||
            Number.isNaN(parsedIntake)
          ) {
            res
              .status(400)
              .json({ error: 'Membership intake deadline must be a valid YYYY-MM-DD date.' });
            return;
          }
        }
        if (
          body.voteThresholdNumerator !== undefined &&
          (!Number.isInteger(voteThresholdNumerator) ||
            voteThresholdNumerator < 1 ||
            voteThresholdNumerator > 10)
        ) {
          res
            .status(400)
            .json({ error: 'Vote quorum numerator must be an integer between 1 and 10.' });
          return;
        }
        if (
          body.voteThresholdDenominator !== undefined &&
          (!Number.isInteger(voteThresholdDenominator) ||
            voteThresholdDenominator < 1 ||
            voteThresholdDenominator > 10)
        ) {
          res
            .status(400)
            .json({ error: 'Vote quorum denominator must be an integer between 1 and 10.' });
          return;
        }
        if (
          body.voteThresholdNumerator !== undefined ||
          body.voteThresholdDenominator !== undefined
        ) {
          const currentCfg = await loadFundConfigOnly();
          const effectiveNumerator =
            body.voteThresholdNumerator !== undefined
              ? voteThresholdNumerator
              : currentCfg.voteThresholdNumerator;
          const effectiveDenominator =
            body.voteThresholdDenominator !== undefined
              ? voteThresholdDenominator
              : currentCfg.voteThresholdDenominator;
          if (effectiveNumerator > effectiveDenominator) {
            res
              .status(400)
              .json({ error: 'Vote quorum numerator cannot exceed the denominator.' });
            return;
          }
        }

        const nextState = await updateDatabaseState((draft) => {
          const cfg = draft.fundConfig;
          const changes: Record<string, { from: unknown; to: unknown }> = {};

          if (typeof body.fundName === 'string' && body.fundName.trim()) {
            const nextName = body.fundName.trim();
            if (nextName !== cfg.fundName) {
              changes.fundName = { from: cfg.fundName, to: nextName };
              cfg.fundName = nextName;
            }
          }
          if (body.currency && body.currency !== cfg.currency) {
            changes.currency = { from: cfg.currency, to: body.currency };
            cfg.currency = body.currency;
          }
          const currentMonthYm = getDhakaCurrentYearMonth().monthKey;
          const prevSchedule = normalizeContributionScheduleEntries(cfg.monthlyContributionSchedule);
          const prevEffectiveRate = resolveMonthlyContributionTarget(cfg, currentMonthYm);
          const prevEffectiveMonth = cfg.monthlyContributionEffectiveMonth;

          if (Array.isArray(body.monthlyContributionSchedule)) {
            const incomingSchedule = normalizeContributionScheduleEntries(
              body.monthlyContributionSchedule
            );
            if (JSON.stringify(prevSchedule) !== JSON.stringify(incomingSchedule)) {
              changes.monthlyContributionSchedule = {
                from: prevSchedule,
                to: incomingSchedule,
              };
            }
            if (incomingSchedule.length > 0) {
              cfg.monthlyContributionSchedule = incomingSchedule;
            } else {
              delete cfg.monthlyContributionSchedule;
            }
          }

          if (body.monthlyContributionAmount !== undefined) {
            const requestedEffectiveMonth = isValidYearMonth(body.monthlyContributionEffectiveMonth)
              ? body.monthlyContributionEffectiveMonth.trim()
              : currentMonthYm;
            const targetBeforeForRequestedMonth = resolveMonthlyContributionTarget(
              cfg,
              requestedEffectiveMonth
            );
            const hasExplicitEffectiveMonth = isValidYearMonth(
              body.monthlyContributionEffectiveMonth
            );
            const rateChanged =
              monthlyContributionAmount !== targetBeforeForRequestedMonth ||
              monthlyContributionAmount !== cfg.monthlyContributionAmount ||
              (hasExplicitEffectiveMonth &&
                requestedEffectiveMonth !== cfg.monthlyContributionEffectiveMonth &&
                monthlyContributionAmount !== targetBeforeForRequestedMonth);

            if (rateChanged || (hasExplicitEffectiveMonth && prevSchedule.length === 0 && monthlyContributionAmount !== cfg.monthlyContributionAmount)) {
              const projectStartYm = (
                isValidIsoDateYmd(body.projectStartDate)
                  ? body.projectStartDate
                  : cfg.projectStartDate || DEFAULT_PROJECT_START_DATE
              ).slice(0, 7);
              const earliestContribYm = draft.contributions
                .map((c) => c.billingMonth)
                .filter((ym) => isValidYearMonth(ym) && ym >= projectStartYm)
                .sort((a, b) => a.localeCompare(b))[0];
              const applied = applyMonthlyContributionRateChange(cfg, {
                amount: monthlyContributionAmount,
                effectiveFromMonth: requestedEffectiveMonth,
                actorName: viewer.name,
                earliestAnchorMonth: earliestContribYm,
                note:
                  typeof body.monthlyContributionNote === 'string'
                    ? body.monthlyContributionNote
                    : undefined,
              });
              cfg.monthlyContributionSchedule = applied.schedule;
              cfg.monthlyContributionEffectiveMonth = applied.effectiveFromMonth;
              cfg.monthlyContributionAmount = applied.activeAmount;
              changes.monthlyContributionAmount = {
                from: prevEffectiveRate,
                to: applied.activeAmount,
              };
              changes.monthlyContributionEffectiveMonth = {
                from: prevEffectiveMonth,
                to: applied.effectiveFromMonth,
              };
              changes.monthlyContributionSchedule = {
                from: prevSchedule,
                to: applied.schedule,
              };
            } else if (Array.isArray(body.monthlyContributionSchedule)) {
              const resolvedActive = resolveMonthlyContributionTarget(cfg, currentMonthYm);
              if (resolvedActive !== cfg.monthlyContributionAmount) {
                changes.monthlyContributionAmount = {
                  from: cfg.monthlyContributionAmount,
                  to: resolvedActive,
                };
                cfg.monthlyContributionAmount = resolvedActive;
              }
            }
          } else if (Array.isArray(body.monthlyContributionSchedule)) {
            const resolvedActive = resolveMonthlyContributionTarget(cfg, currentMonthYm);
            if (resolvedActive !== cfg.monthlyContributionAmount) {
              changes.monthlyContributionAmount = {
                from: cfg.monthlyContributionAmount,
                to: resolvedActive,
              };
              cfg.monthlyContributionAmount = resolvedActive;
            }
          }
          if (body.contributionReviewIntervalMonths !== undefined) {
            const nextInterval = Number(body.contributionReviewIntervalMonths);
            const prevInterval = resolveContributionReviewIntervalMonths(cfg);
            if (nextInterval !== prevInterval) {
              changes.contributionReviewIntervalMonths = {
                from: prevInterval,
                to: nextInterval,
              };
            }
            cfg.contributionReviewIntervalMonths = nextInterval;
          }
          if (body.maxLoanAmount !== undefined && maxLoanAmount !== cfg.maxLoanAmount) {
            changes.maxLoanAmount = { from: cfg.maxLoanAmount, to: maxLoanAmount };
            cfg.maxLoanAmount = maxLoanAmount;
          }
          if (
            body.maxInstallmentMonths !== undefined &&
            maxInstallmentMonths !== cfg.maxInstallmentMonths
          ) {
            changes.maxInstallmentMonths = {
              from: cfg.maxInstallmentMonths,
              to: maxInstallmentMonths,
            };
            cfg.maxInstallmentMonths = maxInstallmentMonths;
          }
          if (
            body.projectStartDate !== undefined &&
            body.projectStartDate !== cfg.projectStartDate
          ) {
            changes.projectStartDate = {
              from: cfg.projectStartDate ?? DEFAULT_PROJECT_START_DATE,
              to: body.projectStartDate,
            };
            cfg.projectStartDate = body.projectStartDate;
          }
          if (body.maturityDate !== undefined && body.maturityDate !== cfg.maturityDate) {
            changes.maturityDate = { from: cfg.maturityDate, to: body.maturityDate };
            cfg.maturityDate = body.maturityDate;
          }
          if (typeof body.halalInvestmentThesis === 'string' && body.halalInvestmentThesis.trim()) {
            const nextThesis = body.halalInvestmentThesis.trim();
            if (nextThesis !== cfg.halalInvestmentThesis) {
              changes.halalInvestmentThesis = {
                from: cfg.halalInvestmentThesis,
                to: nextThesis,
              };
              cfg.halalInvestmentThesis = nextThesis;
            }
          }
          if (typeof body.autoSyncSheet === 'boolean' && body.autoSyncSheet !== cfg.autoSyncSheet) {
            changes.autoSyncSheet = { from: Boolean(cfg.autoSyncSheet), to: body.autoSyncSheet };
            cfg.autoSyncSheet = body.autoSyncSheet;
          }
          if (
            body.maxMembersCap !== undefined &&
            Number.isInteger(Number(body.maxMembersCap)) &&
            Number(body.maxMembersCap) >= 1 &&
            Number(body.maxMembersCap) <= 500
          ) {
            const nextVal = Number(body.maxMembersCap);
            if (nextVal !== cfg.maxMembersCap) {
              changes.maxMembersCap = { from: cfg.maxMembersCap ?? 20, to: nextVal };
              cfg.maxMembersCap = nextVal;
            }
          }
          if (
            body.loanSavingsCapPct !== undefined &&
            Number.isFinite(Number(body.loanSavingsCapPct)) &&
            Number(body.loanSavingsCapPct) >= 0 &&
            Number(body.loanSavingsCapPct) <= 100
          ) {
            const nextVal = Number(body.loanSavingsCapPct);
            if (nextVal !== cfg.loanSavingsCapPct) {
              changes.loanSavingsCapPct = { from: cfg.loanSavingsCapPct ?? 75, to: nextVal };
              cfg.loanSavingsCapPct = nextVal;
            }
          }
          if (
            body.monthlyDueDay !== undefined &&
            Number.isInteger(Number(body.monthlyDueDay)) &&
            Number(body.monthlyDueDay) >= 1 &&
            Number(body.monthlyDueDay) <= 28
          ) {
            const nextVal = Number(body.monthlyDueDay);
            if (nextVal !== cfg.monthlyDueDay) {
              changes.monthlyDueDay = { from: cfg.monthlyDueDay ?? 10, to: nextVal };
              cfg.monthlyDueDay = nextVal;
            }
          }
          if (
            body.registrationFeeAmount !== undefined &&
            Number.isFinite(Number(body.registrationFeeAmount)) &&
            Number(body.registrationFeeAmount) >= 0
          ) {
            const nextVal = Number(body.registrationFeeAmount);
            if (nextVal !== cfg.registrationFeeAmount) {
              changes.registrationFeeAmount = { from: cfg.registrationFeeAmount ?? 200, to: nextVal };
              cfg.registrationFeeAmount = nextVal;
            }
          }
          if (typeof body.membershipIntakeDeadline === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.membershipIntakeDeadline)) {
            if (body.membershipIntakeDeadline !== cfg.membershipIntakeDeadline) {
              changes.membershipIntakeDeadline = {
                from: cfg.membershipIntakeDeadline ?? '2027-07-31',
                to: body.membershipIntakeDeadline,
              };
              cfg.membershipIntakeDeadline = body.membershipIntakeDeadline;
            }
          }
          if (
            body.voteThresholdNumerator !== undefined ||
            body.voteThresholdDenominator !== undefined
          ) {
            const resolvedNum =
              body.voteThresholdNumerator !== undefined
                ? voteThresholdNumerator
                : cfg.voteThresholdNumerator;
            const resolvedDen =
              body.voteThresholdDenominator !== undefined
                ? voteThresholdDenominator
                : cfg.voteThresholdDenominator;
            if (resolvedNum <= resolvedDen) {
              if (resolvedNum !== cfg.voteThresholdNumerator) {
                changes.voteThresholdNumerator = {
                  from: cfg.voteThresholdNumerator,
                  to: resolvedNum,
                };
                cfg.voteThresholdNumerator = resolvedNum;
              }
              if (resolvedDen !== cfg.voteThresholdDenominator) {
                changes.voteThresholdDenominator = {
                  from: cfg.voteThresholdDenominator,
                  to: resolvedDen,
                };
                cfg.voteThresholdDenominator = resolvedDen;
              }
            }
          }
          if (typeof body.googleSheetId === 'string') {
            const trimmedId = body.googleSheetId.trim();
            if ((trimmedId || undefined) !== cfg.googleSheetId) {
              changes.googleSheetId = { from: cfg.googleSheetId || null, to: trimmedId || null };
            }
            cfg.googleSheetId = trimmedId || undefined;
            if (!trimmedId) {
              cfg.googleSheetUrl = undefined;
              cfg.googleSheetTitle = undefined;
            }
          }
          if (typeof body.monthlyReportAutoEmail === 'boolean') {
            if (body.monthlyReportAutoEmail !== (cfg.monthlyReportAutoEmail ?? true)) {
              changes.monthlyReportAutoEmail = {
                from: cfg.monthlyReportAutoEmail ?? true,
                to: body.monthlyReportAutoEmail,
              };
            }
            cfg.monthlyReportAutoEmail = body.monthlyReportAutoEmail;
          }
          if (body.emailTemplates !== undefined) {
            const prevJson = JSON.stringify(cfg.emailTemplates || {});
            const mergedTemplates = mergeEmailTemplateCollections(
              cfg.emailTemplates,
              body.emailTemplates
            );
            const nextJson = JSON.stringify(mergedTemplates || {});
            if (prevJson !== nextJson) {
              changes.emailTemplates = {
                from: Object.keys(cfg.emailTemplates || {}),
                to: Object.keys(mergedTemplates || {}),
              };
            }
            cfg.emailTemplates = mergedTemplates;
          }
          if (hasMobileMemberIconsField) {
            const prevJson = JSON.stringify(cfg.mobileMemberOverviewIcons || null);
            const nextJson = JSON.stringify(validatedMobileMemberIcons || null);
            if (prevJson !== nextJson) {
              changes.mobileMemberOverviewIcons = {
                from: cfg.mobileMemberOverviewIcons || null,
                to: validatedMobileMemberIcons || null,
              };
            }
            if (validatedMobileMemberIcons === null) {
              delete cfg.mobileMemberOverviewIcons;
            } else if (validatedMobileMemberIcons) {
              cfg.mobileMemberOverviewIcons = validatedMobileMemberIcons;
            }
          }
          if (hasCentralAccountField) {
            const prevCentral = cfg.centralAccount || null;
            const nextCentral = validatedCentralAccount || null;
            if (JSON.stringify(prevCentral) !== JSON.stringify(nextCentral)) {
              changes.centralAccount = { from: prevCentral, to: nextCentral };
            }
            if (nextCentral === null) {
              delete cfg.centralAccount;
            } else {
              cfg.centralAccount = nextCentral;
            }
          }
          cfg.updatedAt = new Date().toISOString();
          cfg.updatedBy = viewer.name;

          appendAuditLog(draft, {
            actor: viewer,
            action: 'FUND_POLICY_UPDATED',
            resourceType: 'config',
            resourceId: cfg.id,
            summary: `${viewer.name} updated cooperative policy (start ${cfg.projectStartDate ?? DEFAULT_PROJECT_START_DATE}, maturity ${cfg.maturityDate}, quorum ${cfg.voteThresholdNumerator}/${cfg.voteThresholdDenominator})`,
            payload: {
              projectStartDate: cfg.projectStartDate ?? DEFAULT_PROJECT_START_DATE,
              maturityDate: cfg.maturityDate,
              voteThresholdNumerator: cfg.voteThresholdNumerator,
              voteThresholdDenominator: cfg.voteThresholdDenominator,
              monthlyContributionAmount: cfg.monthlyContributionAmount,
              monthlyContributionEffectiveMonth: cfg.monthlyContributionEffectiveMonth,
              monthlyContributionSchedule: cfg.monthlyContributionSchedule,
              maxLoanAmount: cfg.maxLoanAmount,
              currency: cfg.currency,
              autoSyncSheet: cfg.autoSyncSheet,
              ...(Object.keys(changes).length > 0 ? { changes } : {}),
            },
          });

          return draft;
        });

        broadcastRealtimeEvent('config:updated', {
          projectStartDate: nextState.fundConfig.projectStartDate,
          maturityDate: nextState.fundConfig.maturityDate,
        });
        broadcastRealtimeEvent('audit:updated', {
          action: 'FUND_POLICY_UPDATED',
          resourceType: 'config',
          resourceId: nextState.fundConfig.id,
        });
        res.json({ config: nextState.fundConfig });
      } catch (err) {
        console.error('Update config error:', err);
        res.status(500).json({ error: 'Failed to update fund configuration.' });
      }
    }
  );

  apiRouter.post(
    '/admin/contribution-review',
    requireAuth,
    requireRole(['admin']),
    async (req: AuthenticatedRequest, res) => {
      try {
        if (!(await assertStepUpTotp(req, res))) return;
        const viewer = req.authUser!;
        const body = (req.body || {}) as {
          decision?: unknown;
          cycleMonth?: unknown;
          newAmount?: unknown;
          effectiveFromMonth?: unknown;
          note?: unknown;
          notifyMembers?: unknown;
        };

        const rawDecision = String(body.decision || '').trim();
        if (rawDecision !== 'kept' && rawDecision !== 'changed') {
          res.status(400).json({ error: 'Decision must be either "kept" or "changed".' });
          return;
        }
        const decision: ContributionRateReviewDecision = rawDecision;

        if (body.cycleMonth !== undefined && body.cycleMonth !== '' && !isValidYearMonth(body.cycleMonth)) {
          res.status(400).json({ error: 'Review cycle month must use YYYY-MM format.' });
          return;
        }
        if (
          body.effectiveFromMonth !== undefined &&
          body.effectiveFromMonth !== '' &&
          !isValidYearMonth(body.effectiveFromMonth)
        ) {
          res.status(400).json({ error: 'Effective month must use YYYY-MM format.' });
          return;
        }

        const now = new Date();
        const nowIso = now.toISOString();
        const currentMonthYm = getDhakaCurrentYearMonth(now).monthKey;
        const cleanNote =
          typeof body.note === 'string' && body.note.trim() ? body.note.trim().slice(0, 500) : undefined;
        const notifyMembers = Boolean(body.notifyMembers);

        const currentCfg = await loadFundConfigOnly();
        const reviewStatus = computeContributionRateReviewStatus(currentCfg, now);
        const cycleMonth = isValidYearMonth(body.cycleMonth)
          ? body.cycleMonth.trim()
          : reviewStatus.activeCycleMonth;
        const effectiveFromMonth = isValidYearMonth(body.effectiveFromMonth)
          ? body.effectiveFromMonth.trim()
          : currentMonthYm;

        const previousAmount = resolveMonthlyContributionTarget(currentCfg, currentMonthYm, now);
        let validatedNewAmount = previousAmount;

        if (decision === 'changed') {
          const parsedAmount = round2(Number(body.newAmount));
          if (!Number.isFinite(parsedAmount) || parsedAmount < 100 || parsedAmount > 10_000_000) {
            res.status(400).json({
              error: 'New monthly savings amount must be between 100 and 10,000,000.',
            });
            return;
          }
          const baselineAtEffective = resolveMonthlyContributionTarget(
            currentCfg,
            effectiveFromMonth,
            now
          );
          if (parsedAmount === baselineAtEffective) {
            res.status(400).json({
              error:
                'New rate matches the existing rate for that month. Choose "Keep Unchanged" or enter a different amount.',
            });
            return;
          }
          validatedNewAmount = parsedAmount;
        }

        let recordedReview: ContributionRateReviewRecord | null = null;

        const nextState = await updateDatabaseState((draft) => {
          const cfg = draft.fundConfig;
          const intervalMonths = resolveContributionReviewIntervalMonths(cfg);
          const periodStartMonth = shiftYearMonth(cycleMonth, -(intervalMonths - 1));
          const periodEndMonth = cycleMonth;
          const prevRateForMonth = resolveMonthlyContributionTarget(cfg, currentMonthYm, now);

          if (decision === 'changed') {
            const projectStartYm = (cfg.projectStartDate || DEFAULT_PROJECT_START_DATE).slice(0, 7);
            const earliestContribYm = draft.contributions
              .map((c) => c.billingMonth)
              .filter((ym) => isValidYearMonth(ym) && ym >= projectStartYm)
              .sort((a, b) => a.localeCompare(b))[0];
            const applied = applyMonthlyContributionRateChange(cfg, {
              amount: validatedNewAmount,
              effectiveFromMonth,
              actorName: viewer.name,
              earliestAnchorMonth: earliestContribYm,
              referenceDate: now,
              note: cleanNote || `${intervalMonths}-month savings rate review`,
            });
            cfg.monthlyContributionSchedule = applied.schedule;
            cfg.monthlyContributionEffectiveMonth = applied.effectiveFromMonth;
            cfg.monthlyContributionAmount = applied.activeAmount;
          }

          const reviewEntry: ContributionRateReviewRecord = {
            id: `rate-rev-${cycleMonth}-${Date.now()}`,
            cycleMonth,
            periodStartMonth,
            periodEndMonth,
            decision,
            previousAmount: prevRateForMonth,
            newAmount: decision === 'kept' ? prevRateForMonth : validatedNewAmount,
            effectiveFromMonth: decision === 'kept' ? cycleMonth : effectiveFromMonth,
            reviewedAt: nowIso,
            reviewedById: viewer.id,
            reviewedByName: viewer.name,
            ...(cleanNote ? { note: cleanNote } : {}),
          };

          const existingReviews = normalizeContributionRateReviews(cfg.contributionRateReviews).filter(
            (r) => r.cycleMonth !== cycleMonth
          );
          cfg.contributionRateReviews = normalizeContributionRateReviews([
            ...existingReviews,
            reviewEntry,
          ]);
          cfg.lastContributionRateReviewAt = nowIso;
          cfg.lastContributionRateReviewMonth = cycleMonth;
          cfg.lastContributionRateReviewOutcome = decision;
          cfg.updatedAt = nowIso;
          cfg.updatedBy = viewer.name;
          recordedReview = reviewEntry;

          appendAuditLog(draft, {
            actor: viewer,
            action: 'CONTRIBUTION_RATE_REVIEWED',
            resourceType: 'config',
            resourceId: cfg.id,
            summary:
              decision === 'kept'
                ? `${viewer.name} completed ${intervalMonths}-month contribution review (${cycleMonth}): kept monthly rate unchanged at ${prevRateForMonth} ${cfg.currency}`
                : `${viewer.name} completed ${intervalMonths}-month contribution review (${cycleMonth}): updated monthly rate from ${prevRateForMonth} to ${validatedNewAmount} ${cfg.currency} effective ${effectiveFromMonth}`,
            payload: {
              review: reviewEntry,
              intervalMonths,
              notifyMembers,
            },
          });

          if (notifyMembers) {
            const cycleLabel = formatBillingMonth(cycleMonth);
            const effLabel = formatBillingMonth(effectiveFromMonth);
            const subject =
              decision === 'kept'
                ? `${intervalMonths}-Month Contribution Review (${cycleLabel}): Rate Unchanged`
                : `${intervalMonths}-Month Contribution Review (${cycleLabel}): Rate Updated from ${effLabel}`;
            const body =
              decision === 'kept'
                ? `As-Salamu Alaikum, after the ${intervalMonths}-month review (${cycleLabel}), monthly savings stays at ${prevRateForMonth} ${cfg.currency}.${cleanNote ? ` Note: ${cleanNote}` : ''}`
                : `As-Salamu Alaikum, after the ${intervalMonths}-month review (${cycleLabel}), monthly savings updates from ${prevRateForMonth} to ${validatedNewAmount} ${cfg.currency} starting ${effLabel}.${cleanNote ? ` Note: ${cleanNote}` : ''}`;

            draft.users
              .filter((u) => u.status === 'active' && !isAdminOnlyUser(u))
              .forEach((member) => {
                queueEmailNotification(draft, {
                  type: 'cooperative_notice',
                  recipientEmail: member.email,
                  recipientName: member.name,
                  recipientUserId: member.id,
                  subject,
                  body,
                  relatedId: reviewEntry.id,
                });
              });
          }

          return draft;
        });

        broadcastRealtimeEvent('config:updated', {
          monthlyContributionAmount: nextState.fundConfig.monthlyContributionAmount,
          lastContributionRateReviewMonth: cycleMonth,
          lastContributionRateReviewOutcome: decision,
        });
        broadcastRealtimeEvent('audit:updated', {
          action: 'CONTRIBUTION_RATE_REVIEWED',
          resourceType: 'config',
          resourceId: nextState.fundConfig.id,
        });
        if (notifyMembers) {
          broadcastRealtimeEvent('notification:created', { type: 'cooperative_notice' });
        }

        res.json({
          config: nextState.fundConfig,
          review: recordedReview,
        });
      } catch (err) {
        console.error('Contribution rate review error:', err);
        res.status(500).json({ error: 'Failed to record monthly savings review.' });
      }
    }
  );

  apiRouter.get(
    '/admin/system-status',
    requireAuth,
    requireRole(['admin']),
    async (_req: AuthenticatedRequest, res) => {
      try {
        const state = await loadDatabaseState();
        const smtpSummary = getSmtpStatusSummary();
        const queueStats = computeEmailQueueStats(state.emailQueue || []);
        const imageKitCfg = getImageKitConfig();
        const imageKitDiag = getImageKitEnvDiagnostics();
        const imageKitHealth = await checkImageKitHealth({ config: imageKitCfg });
        const hasImgbb = Boolean(process.env.IMGBB_API_KEY?.trim());
        const diag = getStorageDiagnostic();
        const mediaAudit = summarizeVaultMediaUrls(state, imageKitCfg?.urlEndpoint);

        res.json({
          storageEngine: diag.storageEngine,
          storageReason: diag.storageReason,
          connectionErrorCode: diag.connectionErrorCode,
          encryption: getEncryptionKeyStatus(),
          smtp: {
            ...smtpSummary,
            queueStats,
          },
          mediaStorage: {
            provider: imageKitCfg ? 'imagekit' : hasImgbb ? 'imgbb' : 'local_vault',
            folder: imageKitCfg?.folder || imageKitDiag.folder || null,
            urlEndpointConfigured: Boolean(imageKitCfg?.urlEndpoint || imageKitDiag.hasUrlEndpoint),
            urlEndpoint: imageKitCfg?.urlEndpoint || imageKitDiag.urlEndpoint || null,
            publicKeyConfigured: Boolean(imageKitCfg?.publicKey || imageKitDiag.hasPublicKey),
            imageKitStatus: imageKitHealth.status,
            imageKitError: imageKitHealth.error || null,
            endpointMismatch: Boolean(imageKitHealth.endpointMismatch),
            detectedEndpointOrigin: imageKitHealth.detectedEndpointOrigin || null,
            mediaAudit,
          },
          geminiAi: {
            configured: Boolean(process.env.GEMINI_API_KEY?.trim()),
            model: 'gemini-4-hydrogen',
          },
          groqAi: {
            configured: isGroqConfigured(),
            model: getGroqModel(),
            features: [
              'Meeting Agenda Rewrite',
            ],
          },
          fcmPush: {
            configuredServer: isPushServerConfigured(),
            vapidConfigured: Boolean(getFirebaseVapidPublicKey()),
            registeredDevicesCount: (state.fcmTokens || []).length,
            subscribedMembersCount: new Set((state.fcmTokens || []).map((t) => t.userId)).size,
          },
          totals: {
            activeMembers: state.users.filter((u) => u.status === 'active').length,
            pendingMembers: state.users.filter(
              (u) => u.status === 'pending_approval' || u.status === 'pending_activation'
            ).length,
            contributionsCount: state.contributions.length,
            loansCount: state.loans.length,
            halalProjectsCount: state.halalProjects.length,
            auditLogsCount: state.auditLogs.length,
          },
          runtime: {
            nodeVersion: process.version,
            uptimeSeconds: Math.floor(process.uptime()),
          },
        });
      } catch (err) {
        console.error('Admin system status error:', err);
        res.status(500).json({ error: 'Failed to load system diagnostics.' });
      }
    }
  );

  apiRouter.post(
    '/admin/email-templates/test',
    requireAuth,
    requireRole(['admin']),
    async (req: AuthenticatedRequest, res) => {
      try {
        if (!(await assertStepUpTotp(req, res))) return;
        const viewer = req.authUser!;
        const rawKey = String(req.body?.templateKey || '').trim();
        if (!isValidEmailTemplateKey(rawKey)) {
          res.status(400).json({ error: 'Invalid email template key.' });
          return;
        }

        const recipientEmail = stripCrlf(
          req.body?.recipientEmail || viewer.email || '',
          254
        ).toLowerCase();
        if (!recipientEmail || !isValidEmailSyntax(recipientEmail)) {
          res.status(400).json({ error: 'Please provide a valid recipient email address.' });
          return;
        }

        const state = await loadDatabaseState();
        const overrides = req.body?.template
          ? mergeEmailTemplateCollections(state.fundConfig.emailTemplates, {
            [rawKey]: req.body.template,
          })
          : state.fundConfig.emailTemplates;

        const preview = buildEmailTemplatePreview({
          key: rawKey,
          templateOverrides: overrides,
          fundName: state.fundConfig.fundName,
          currency: state.fundConfig.currency,
        });

        const testSubject = `[TEST] ${preview.subject}`;
        const result = await sendEmail({
          to: recipientEmail,
          subject: testSubject,
          text: preview.text,
          html: preview.html,
          category: 'template_test',
          skipQueue: !Boolean(req.body?.queueOnFailure),
          bypassAuthCooldown: true,
        });

        res.json({
          ok: true,
          sent: result.sent,
          smtpConfigured: isSmtpConfigured(),
          recipientEmail,
          subject: testSubject,
          reason: result.reason,
          queuedId: result.queuedId,
        });
      } catch (err) {
        console.error('Test email template dispatch error:', err);
        res.status(500).json({ error: 'Failed to dispatch test email.' });
      }
    }
  );

  apiRouter.get(
    '/admin/email-queue',
    requireAuth,
    requireRole(['admin']),
    async (req: AuthenticatedRequest, res) => {
      try {
        const state = await loadDatabaseState();
        const allItems = state.emailQueue || [];
        const stats = computeEmailQueueStats(allItems);
        const statusFilter = String(req.query?.status || 'all').trim().toLowerCase();

        const filtered = allItems
          .filter((item) => {
            if (statusFilter === 'attention') {
              return (
                item.status === 'failed' ||
                item.status === 'retrying' ||
                item.status === 'pending'
              );
            }
            if (
              statusFilter === 'pending' ||
              statusFilter === 'retrying' ||
              statusFilter === 'failed' ||
              statusFilter === 'sent'
            ) {
              return item.status === statusFilter;
            }
            return true;
          })
          .map(sanitizeQueueItemForMonitor);

        res.json({
          items: filtered,
          stats,
          smtpConfigured: isSmtpConfigured(),
        });
      } catch (err) {
        console.error('Load email queue error:', err);
        res.status(500).json({ error: 'Failed to load email retry queue.' });
      }
    }
  );

  apiRouter.post(
    '/admin/email-queue/process',
    requireAuth,
    requireRole(['admin']),
    async (req: AuthenticatedRequest, res) => {
      try {
        const viewer = req.authUser!;
        const result = await processDueEmailQueue({
          forceAllPending: req.body?.forceAllPending !== false,
          limit: 50,
        });

        if (result.processed > 0) {
          await updateDatabaseState((draft) => {
            appendAuditLog(draft, {
              actor: viewer,
              action: 'EMAIL_QUEUE_PROCESSED',
              resourceType: 'notification',
              resourceId: 'email-queue',
              summary: `${viewer.name} processed ${result.processed} queued email(s): ${result.sent} sent, ${result.failed} failed`,
              payload: result,
            });
            return draft;
          });
          broadcastRealtimeEvent('audit:updated', { action: 'EMAIL_QUEUE_PROCESSED' });
        }

        const nextState = await loadDatabaseState();
        res.json({
          ok: true,
          ...result,
          stats: computeEmailQueueStats(nextState.emailQueue || []),
          smtpConfigured: isSmtpConfigured(),
        });
      } catch (err) {
        console.error('Process email queue error:', err);
        res.status(500).json({ error: 'Failed to process email queue.' });
      }
    }
  );

  apiRouter.post(
    '/admin/email-queue/retry-all',
    requireAuth,
    requireRole(['admin']),
    async (req: AuthenticatedRequest, res) => {
      try {
        const viewer = req.authUser!;
        const result = await retryAllFailedEmailQueueItems();

        if (result.queuedCount > 0) {
          await updateDatabaseState((draft) => {
            appendAuditLog(draft, {
              actor: viewer,
              action: 'EMAIL_QUEUE_RETRY_ALL',
              resourceType: 'notification',
              resourceId: 'email-queue',
              summary: `${viewer.name} retried ${result.queuedCount} queued/failed email(s): ${result.sent} sent, ${result.failed} still failed`,
              payload: result,
            });
            return draft;
          });
          broadcastRealtimeEvent('audit:updated', { action: 'EMAIL_QUEUE_RETRY_ALL' });
        }

        const nextState = await loadDatabaseState();
        res.json({
          ok: true,
          ...result,
          stats: computeEmailQueueStats(nextState.emailQueue || []),
          smtpConfigured: isSmtpConfigured(),
        });
      } catch (err) {
        console.error('Retry all email queue error:', err);
        res.status(500).json({ error: 'Failed to retry failed emails.' });
      }
    }
  );

  apiRouter.post(
    '/admin/email-queue/:id/retry',
    requireAuth,
    requireRole(['admin']),
    async (req: AuthenticatedRequest, res) => {
      try {
        const viewer = req.authUser!;
        const id = String(req.params.id || '');
        const result = await retryEmailQueueItemNow(id);
        if (!result.found) {
          res.status(404).json({ error: 'Email queue entry not found.' });
          return;
        }

        await updateDatabaseState((draft) => {
          appendAuditLog(draft, {
            actor: viewer,
            action: 'EMAIL_QUEUE_ITEM_RETRIED',
            resourceType: 'notification',
            resourceId: id,
            summary: `${viewer.name} manually retried queued email ${id} (${result.sent ? 'delivered' : 'failed'})`,
            payload: { id, sent: result.sent, reason: result.reason },
          });
          return draft;
        });
        broadcastRealtimeEvent('audit:updated', { action: 'EMAIL_QUEUE_ITEM_RETRIED' });

        const nextState = await loadDatabaseState();
        res.json({
          ok: true,
          sent: result.sent,
          reason: result.reason,
          item: result.item ? sanitizeQueueItemForMonitor(result.item) : undefined,
          stats: computeEmailQueueStats(nextState.emailQueue || []),
          smtpConfigured: isSmtpConfigured(),
        });
      } catch (err) {
        console.error('Retry single email queue item error:', err);
        res.status(500).json({ error: 'Failed to retry email delivery.' });
      }
    }
  );

  apiRouter.delete(
    '/admin/email-queue/sent',
    requireAuth,
    requireRole(['admin']),
    async (req: AuthenticatedRequest, res) => {
      try {
        const viewer = req.authUser!;
        let removedCount = 0;
        const nextState = await updateDatabaseState((draft) => {
          const before = (draft.emailQueue || []).length;
          draft.emailQueue = (draft.emailQueue || []).filter((item) => item.status !== 'sent');
          removedCount = before - draft.emailQueue.length;
          if (removedCount > 0) {
            appendAuditLog(draft, {
              actor: viewer,
              action: 'EMAIL_QUEUE_CLEARED_SENT',
              resourceType: 'notification',
              resourceId: 'email-queue',
              summary: `${viewer.name} cleared ${removedCount} delivered email log(s) from the queue`,
              payload: { removedCount },
            });
          }
          return draft;
        });

        broadcastRealtimeEvent('email-queue:updated', { action: 'cleared_sent', removedCount });
        res.json({
          ok: true,
          removedCount,
          stats: computeEmailQueueStats(nextState.emailQueue || []),
        });
      } catch (err) {
        console.error('Clear sent email queue error:', err);
        res.status(500).json({ error: 'Failed to clear delivered email queue items.' });
      }
    }
  );

  apiRouter.delete(
    '/admin/email-queue/:id',
    requireAuth,
    requireRole(['admin']),
    async (req: AuthenticatedRequest, res) => {
      try {
        if (!(await assertStepUpTotp(req, res))) return;
        const viewer = req.authUser!;
        const id = String(req.params.id || '');
        let removedSubject = '';

        const nextState = await updateDatabaseState((draft) => {
          const idx = (draft.emailQueue || []).findIndex((q) => q.id === id);
          if (idx === -1) return draft;
          const [removed] = draft.emailQueue!.splice(idx, 1);
          removedSubject = removed.subject;
          appendAuditLog(draft, {
            actor: viewer,
            action: 'EMAIL_QUEUE_ITEM_DELETED',
            resourceType: 'notification',
            resourceId: id,
            summary: `${viewer.name} discarded queued email "${removed.subject}"`,
            payload: { id, to: removed.to, status: removed.status },
          });
          return draft;
        });

        if (!removedSubject) {
          res.status(404).json({ error: 'Email queue entry not found.' });
          return;
        }

        broadcastRealtimeEvent('email-queue:updated', { action: 'deleted', id });
        broadcastRealtimeEvent('audit:updated', { action: 'EMAIL_QUEUE_ITEM_DELETED' });
        res.json({
          ok: true,
          id,
          stats: computeEmailQueueStats(nextState.emailQueue || []),
        });
      } catch (err) {
        console.error('Delete email queue item error:', err);
        res.status(500).json({ error: 'Failed to delete email queue item.' });
      }
    }
  );

  apiRouter.post(
    '/admin/constitution',
    requireAuth,
    requireRole(['admin']),
    uploadRateLimiter,
    async (req: AuthenticatedRequest, res) => {
      try {
        if (!(await assertStepUpTotp(req, res))) return;
        const viewer = req.authUser!;
        const rawData = String(req.body?.fileBase64 || req.body?.pdfBase64 || '').trim();
        const preUploadedUrl = String(req.body?.constitutionPdfUrl || '').trim();
        const preUploadedName = String(req.body?.constitutionPdfName || req.body?.name || '').trim();
        const preUploadedFileId = String(req.body?.constitutionPdfFileId || '').trim();
        const rawTitle = String(
          req.body?.title || req.body?.name || 'cooperative-constitution'
        ).trim();

        const currentState = await loadDatabaseState();
        const imagekitConfig = getImageKitConfig();

        let storedUrl = '';
        let storedFilename = '';
        let storedFileId = '';
        let sizeBytes = 0;
        let provider: 'imagekit' | 'local_vault' = 'local_vault';

        if (preUploadedUrl && !rawData) {
          if (!imagekitConfig || !isImageKitUrl(preUploadedUrl, imagekitConfig.urlEndpoint)) {
            res.status(400).json({
              error: 'Direct constitution PDF URL must come from the configured ImageKit.io CDN.',
            });
            return;
          }
          const safeName = path.basename(preUploadedName || preUploadedUrl.split('?')[0]);
          if (!/\.pdf$/i.test(safeName)) {
            res.status(400).json({
              error: 'Official Cooperative Constitution must be uploaded as a valid PDF document.',
            });
            return;
          }
          storedUrl = preUploadedUrl;
          storedFilename = safeName;
          storedFileId = preUploadedFileId;
          provider = 'imagekit';
        } else {
          let decoded: ReturnType<typeof validateAndDecodeUpload>;
          try {
            decoded = validateAndDecodeUpload({
              rawData,
              rawName: rawTitle,
              category: 'cooperative-constitution',
              subject:
                rawTitle !== 'cooperative-constitution'
                  ? rawTitle
                  : currentState.fundConfig.fundName,
              fallbackMimeType: 'application/pdf',
            });
          } catch (validationErr) {
            res.status(400).json({
              error:
                validationErr instanceof Error
                  ? validationErr.message
                  : 'Invalid Constitution PDF payload.',
            });
            return;
          }

          if (!decoded.isPdf) {
            res.status(400).json({
              error: 'Official Cooperative Constitution must be uploaded as a valid PDF document.',
            });
            return;
          }

          storedFilename = decoded.filename;
          sizeBytes = decoded.buffer.length;

          if (imagekitConfig) {
            const uploaded = await uploadToImageKit({
              fileName: decoded.filename,
              base64Payload: decoded.base64Payload,
              mimeType: decoded.mimeType,
              category: 'cooperative-constitution',
              config: imagekitConfig,
            });
            storedUrl = uploaded.url;
            storedFileId = uploaded.fileId;
            provider = uploaded.provider;
          } else {
            if (!fs.existsSync(UPLOADS_DIR)) {
              fs.mkdirSync(UPLOADS_DIR, { recursive: true });
            }
            fs.writeFileSync(path.join(UPLOADS_DIR, decoded.filename), decoded.buffer);
            storedUrl = `/api/uploads/${decoded.filename}`;
          }
        }

        const uploadedAt = new Date().toISOString();
        let previousUrl: string | undefined;
        let previousFileId: string | undefined;
        const nextState = await updateDatabaseState((draft) => {
          const cfg = draft.fundConfig;
          const previousName = cfg.constitutionPdfName || null;
          previousUrl = cfg.constitutionPdfUrl;
          previousFileId = cfg.constitutionPdfFileId;
          cfg.constitutionPdfUrl = storedUrl;
          cfg.constitutionPdfName = storedFilename;
          cfg.constitutionPdfFileId = storedFileId || undefined;
          cfg.constitutionUploadedAt = uploadedAt;
          cfg.constitutionUploadedBy = viewer.name;
          cfg.updatedAt = uploadedAt;
          cfg.updatedBy = viewer.name;

          appendAuditLog(draft, {
            actor: viewer,
            action: 'CONSTITUTION_PDF_UPDATED',
            resourceType: 'config',
            resourceId: cfg.id,
            summary: `${viewer.name} uploaded cooperative Constitution PDF (${storedFilename})`,
            payload: {
              constitutionPdfName: storedFilename,
              constitutionPdfUrl: storedUrl,
              constitutionPdfFileId: storedFileId || undefined,
              provider,
              sizeBytes,
              previousConstitutionPdfName: previousName,
            },
          });
          return draft;
        });

        if (previousUrl || previousFileId) {
          void cleanupOrphanedMediaAssets(
            [{ url: previousUrl, fileId: previousFileId }],
            nextState
          );
        }

        broadcastRealtimeEvent('config:updated', {
          constitutionPdfUrl: storedUrl,
          constitutionPdfName: storedFilename,
        });
        broadcastRealtimeEvent('audit:updated', {
          action: 'CONSTITUTION_PDF_UPDATED',
          resourceType: 'config',
          resourceId: nextState.fundConfig.id,
        });

        res.json({
          config: nextState.fundConfig,
          constitutionPdfUrl: storedUrl,
          constitutionPdfName: storedFilename,
          provider,
        });
      } catch (err) {
        console.error('Constitution upload error:', err);
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Failed to upload Constitution PDF.',
        });
      }
    }
  );

  apiRouter.delete(
    '/admin/constitution',
    requireAuth,
    requireRole(['admin']),
    async (req: AuthenticatedRequest, res) => {
      try {
        if (!(await assertStepUpTotp(req, res))) return;
        const viewer = req.authUser!;
        const now = new Date().toISOString();
        let removedUrl: string | undefined;
        let removedFileId: string | undefined;

        const nextState = await updateDatabaseState((draft) => {
          const cfg = draft.fundConfig;
          const previousName = cfg.constitutionPdfName || null;
          removedUrl = cfg.constitutionPdfUrl;
          removedFileId = cfg.constitutionPdfFileId;
          cfg.constitutionPdfUrl = undefined;
          cfg.constitutionPdfName = undefined;
          cfg.constitutionPdfFileId = undefined;
          cfg.constitutionUploadedAt = undefined;
          cfg.constitutionUploadedBy = undefined;
          cfg.updatedAt = now;
          cfg.updatedBy = viewer.name;

          appendAuditLog(draft, {
            actor: viewer,
            action: 'CONSTITUTION_PDF_REMOVED',
            resourceType: 'config',
            resourceId: cfg.id,
            summary: `${viewer.name} removed the cooperative Constitution PDF (${previousName || 'unlisted'})`,
            payload: { previousConstitutionPdfName: previousName },
          });
          return draft;
        });

        if (removedUrl || removedFileId) {
          void cleanupOrphanedMediaAssets(
            [{ url: removedUrl, fileId: removedFileId }],
            nextState
          );
        }

        broadcastRealtimeEvent('config:updated', {
          constitutionPdfUrl: null,
          constitutionPdfName: null,
        });
        broadcastRealtimeEvent('audit:updated', {
          action: 'CONSTITUTION_PDF_REMOVED',
          resourceType: 'config',
          resourceId: nextState.fundConfig.id,
        });

        res.json({ config: nextState.fundConfig });
      } catch (err) {
        console.error('Constitution delete error:', err);
        res.status(500).json({ error: 'Failed to remove Constitution PDF.' });
      }
    }
  );

  apiRouter.post(
    '/admin/media/sync',
    requireAuth,
    requireRole(['admin']),
    async (req: AuthenticatedRequest, res) => {
      try {
        const viewer = req.authUser!;
        const purgeOrphans = Boolean(req.body?.purgeOrphans);
        if (purgeOrphans && !(await assertStepUpTotp(req, res))) return;

        const cfg = getImageKitConfig();
        const health = await checkImageKitHealth({ config: cfg });
        let state = await loadDatabaseState();

        let migratedLocalCount = 0;
        let missingLocalCount = 0;
        let repairedPhotoDriftCount = 0;
        let purgedOrphansCount = 0;

        const localMigratedMap = new Map<string, { url: string; fileId: string }>();

        // 1. If ImageKit is reachable, migrate any existing local_vault /api/uploads/* files on disk to ImageKit.io
        if (cfg && health.status === 'connected') {
          const { rawUrls } = collectVaultMediaUrls(state);
          const localUrls = rawUrls.filter((u) => u.startsWith('/api/uploads/'));
          const uploadsRoot = path.resolve(UPLOADS_DIR);

          for (const localUrl of localUrls) {
            const safeName = path.basename(localUrl);
            if (!safeName || !/^[a-zA-Z0-9._-]+$/.test(safeName)) continue;
            const filePath = path.resolve(uploadsRoot, safeName);
            if (!filePath.startsWith(uploadsRoot + path.sep) || !fs.existsSync(filePath)) {
              missingLocalCount += 1;
              continue;
            }
            const ext = path.extname(safeName).toLowerCase();
            const mimeType = ALLOWED_LOCAL_UPLOAD_TYPES[ext];
            if (!mimeType) continue;

            const category: UploadDocumentCategory = safeName.startsWith('cooperative-constitution')
              ? 'cooperative-constitution'
              : safeName.startsWith('member-kyc-photo')
                ? 'member-kyc-photo'
                : safeName.startsWith('member-nid-front')
                  ? 'member-nid-front'
                  : safeName.startsWith('member-nid-back')
                    ? 'member-nid-back'
                    : safeName.startsWith('member-signature')
                      ? 'member-signature'
                      : safeName.startsWith('member-signed-agreement')
                        ? 'member-signed-agreement'
                        : safeName.startsWith('nominee-kyc-photo')
                          ? 'nominee-kyc-photo'
                          : safeName.startsWith('nominee-identity-front')
                            ? 'nominee-identity-front'
                            : safeName.startsWith('nominee-identity-back')
                              ? 'nominee-identity-back'
                              : safeName.startsWith('contribution-receipt')
                                ? 'contribution-receipt'
                                : safeName.startsWith('loan-repayment-slip')
                                  ? 'loan-repayment-slip'
                                  : 'document';
            try {
              const buf = fs.readFileSync(filePath);
              const uploaded = await uploadToImageKit({
                fileName: safeName,
                base64Payload: buf.toString('base64'),
                mimeType,
                category,
                config: cfg,
              });
              localMigratedMap.set(localUrl, { url: uploaded.url, fileId: uploaded.fileId });
            } catch (uploadErr) {
              console.warn(`[ImageKit Sync] Failed to migrate local file ${safeName}:`, uploadErr);
            }
          }
        }

        // 2. Fetch ImageKit folder files (when connected) to reconcile fileIds & detect orphans
        const remoteFiles =
          cfg && health.status === 'connected'
            ? await listImageKitFilesInFolder({ folder: cfg.folder, config: cfg }).catch(() => [])
            : [];

        const remoteByCleanUrl = new Map<string, (typeof remoteFiles)[number]>();
        for (const file of remoteFiles) {
          const key = normalizeMediaUrlKey(file.url);
          if (key) remoteByCleanUrl.set(key, file);
        }

        const mapUrl = (val?: string | null): string | undefined => {
          if (!val) return val ?? undefined;
          return localMigratedMap.get(val)?.url || val;
        };

        // 3. Apply DB URL migrations, photoUrl drift repairs, and constitutionPdfFileId backfill atomically
        const constitutionFileMatch =
          state.fundConfig?.constitutionPdfUrl && !state.fundConfig?.constitutionPdfFileId
            ? remoteByCleanUrl.get(normalizeMediaUrlKey(state.fundConfig.constitutionPdfUrl))
            : undefined;

        let needsDbWrite = localMigratedMap.size > 0 || Boolean(constitutionFileMatch);
        if (!needsDbWrite) {
          for (const u of state.users || []) {
            if (u.encryptedRegistrationDetails) {
              try {
                const reg = decryptSensitiveObject<UserRegistrationDetails>(
                  u.encryptedRegistrationDetails
                );
                const regPhoto = String(reg.photoUrl || '').trim();
                const topPhoto = String(u.photoUrl || '').trim();
                if (reg.gender !== 'female' && regPhoto && regPhoto !== topPhoto) {
                  needsDbWrite = true;
                  break;
                }
                if (reg.gender === 'female' && topPhoto) {
                  needsDbWrite = true;
                  break;
                }
              } catch {
                // ignore
              }
            }
          }
        }

        if (needsDbWrite) {
          state = await updateDatabaseState((draft) => {
            if (draft.fundConfig.constitutionPdfUrl) {
              const migrated = localMigratedMap.get(draft.fundConfig.constitutionPdfUrl);
              if (migrated) {
                draft.fundConfig.constitutionPdfUrl = migrated.url;
                draft.fundConfig.constitutionPdfFileId = migrated.fileId || undefined;
                migratedLocalCount += 1;
              } else if (constitutionFileMatch && !draft.fundConfig.constitutionPdfFileId) {
                draft.fundConfig.constitutionPdfFileId = constitutionFileMatch.fileId;
              }
            }

            for (const u of draft.users || []) {
              if (u.photoUrl && localMigratedMap.has(u.photoUrl)) {
                u.photoUrl = localMigratedMap.get(u.photoUrl)!.url;
                migratedLocalCount += 1;
              }
              if (u.encryptedRegistrationDetails) {
                try {
                  const reg = decryptSensitiveObject<UserRegistrationDetails>(
                    u.encryptedRegistrationDetails
                  );
                  let regChanged = false;
                  const checkReplace = (cur?: string) => {
                    const next = mapUrl(cur);
                    if (cur && next && next !== cur) {
                      migratedLocalCount += 1;
                      regChanged = true;
                      return next;
                    }
                    return cur;
                  };
                  reg.photoUrl = checkReplace(reg.photoUrl) || '';
                  reg.nidFrontUrl = checkReplace(reg.nidFrontUrl);
                  reg.nidBackUrl = checkReplace(reg.nidBackUrl);
                  reg.signatureUrl = checkReplace(reg.signatureUrl);
                  reg.agreementPhotoUrl = checkReplace(reg.agreementPhotoUrl);
                  if (Array.isArray(reg.nominees)) {
                    reg.nominees = reg.nominees.map((nom) => ({
                      ...nom,
                      photoUrl: checkReplace(nom.photoUrl),
                      identityFrontUrl: checkReplace(nom.identityFrontUrl),
                      identityBackUrl: checkReplace(nom.identityBackUrl),
                    }));
                  }

                  // Repair top-level user.photoUrl <-> reg.photoUrl sync drift
                  const expectedTopPhoto =
                    reg.gender === 'female' ? undefined : String(reg.photoUrl || '').trim() || undefined;
                  if ((u.photoUrl || undefined) !== expectedTopPhoto) {
                    u.photoUrl = expectedTopPhoto;
                    repairedPhotoDriftCount += 1;
                  }

                  if (regChanged) {
                    u.encryptedRegistrationDetails = encryptSensitiveObject(reg);
                  }
                } catch {
                  // skip
                }
              }
            }

            for (const reqItem of draft.profileChangeRequests || []) {
              const ch = reqItem.requestedChanges;
              if (!ch) continue;
              if (ch.photoUrl && localMigratedMap.has(ch.photoUrl)) {
                ch.photoUrl = localMigratedMap.get(ch.photoUrl)!.url;
                migratedLocalCount += 1;
              }
              if (ch.nidFrontUrl && localMigratedMap.has(ch.nidFrontUrl)) {
                ch.nidFrontUrl = localMigratedMap.get(ch.nidFrontUrl)!.url;
                migratedLocalCount += 1;
              }
              if (ch.nidBackUrl && localMigratedMap.has(ch.nidBackUrl)) {
                ch.nidBackUrl = localMigratedMap.get(ch.nidBackUrl)!.url;
                migratedLocalCount += 1;
              }
              if (ch.signatureUrl && localMigratedMap.has(ch.signatureUrl)) {
                ch.signatureUrl = localMigratedMap.get(ch.signatureUrl)!.url;
                migratedLocalCount += 1;
              }
              if (Array.isArray(ch.nominees)) {
                ch.nominees = ch.nominees.map((nom) => {
                  const p = nom.photoUrl ? mapUrl(nom.photoUrl) : nom.photoUrl;
                  const f = nom.identityFrontUrl ? mapUrl(nom.identityFrontUrl) : nom.identityFrontUrl;
                  const b = nom.identityBackUrl ? mapUrl(nom.identityBackUrl) : nom.identityBackUrl;
                  return { ...nom, photoUrl: p, identityFrontUrl: f, identityBackUrl: b };
                });
              }
            }

            for (const c of draft.contributions || []) {
              if (c.receiptPhotoUrl && localMigratedMap.has(c.receiptPhotoUrl)) {
                c.receiptPhotoUrl = localMigratedMap.get(c.receiptPhotoUrl)!.url;
                migratedLocalCount += 1;
              }
            }

            for (const l of draft.loans || []) {
              if (
                l.accountsDisbursement?.receiptPhotoUrl &&
                localMigratedMap.has(l.accountsDisbursement.receiptPhotoUrl)
              ) {
                l.accountsDisbursement.receiptPhotoUrl = localMigratedMap.get(
                  l.accountsDisbursement.receiptPhotoUrl
                )!.url;
                migratedLocalCount += 1;
              }
              for (const inst of l.installments || []) {
                if (inst.receiptPhotoUrl && localMigratedMap.has(inst.receiptPhotoUrl)) {
                  inst.receiptPhotoUrl = localMigratedMap.get(inst.receiptPhotoUrl)!.url;
                  migratedLocalCount += 1;
                }
              }
            }

            appendAuditLog(draft, {
              actor: viewer,
              action: 'MEDIA_IMAGEKIT_SYNCED',
              resourceType: 'config',
              resourceId: draft.fundConfig.id,
              summary: `${viewer.name} synchronized ImageKit.io media (${migratedLocalCount} local file(s) migrated, ${repairedPhotoDriftCount} profile photo drift(s) repaired)`,
              payload: {
                migratedLocalCount,
                missingLocalCount,
                repairedPhotoDriftCount,
              },
            });

            return draft;
          });
        }

        // 4. Identify orphaned ImageKit files not referenced by any DB record
        const postSyncRefs = collectVaultMediaUrls(state);
        const orphanedFiles = remoteFiles.filter(
          (file) => !postSyncRefs.normalizedKeys.has(normalizeMediaUrlKey(file.url))
        );

        if (purgeOrphans && cfg && orphanedFiles.length > 0) {
          const batchResult = await deleteImageKitFilesBatch(
            orphanedFiles.map((f) => f.fileId),
            cfg
          );
          purgedOrphansCount = batchResult.deletedCount;
          if (purgedOrphansCount > 0) {
            await updateDatabaseState((draft) => {
              appendAuditLog(draft, {
                actor: viewer,
                action: 'MEDIA_IMAGEKIT_ORPHANS_PURGED',
                resourceType: 'config',
                resourceId: draft.fundConfig.id,
                summary: `${viewer.name} purged ${purgedOrphansCount} unreferenced orphaned file(s) from ImageKit.io`,
                payload: { purgedOrphansCount },
              });
              return draft;
            });
          }
        }

        if (migratedLocalCount > 0 || repairedPhotoDriftCount > 0) {
          broadcastRealtimeEvent('config:updated', {});
          broadcastRealtimeEvent('members:updated', {});
          broadcastRealtimeEvent('contributions:updated', {});
          broadcastRealtimeEvent('loan:reviewed', {});
        }

        const summaryAfter = summarizeVaultMediaUrls(state, cfg?.urlEndpoint);
        const report: MediaSyncReport = {
          checkedAt: new Date().toISOString(),
          imageKitStatus: health.status,
          imageKitError: health.error || null,
          folder: cfg?.folder || null,
          totalReferences: summaryAfter.totalReferences,
          imagekitReferences: summaryAfter.imagekitCount,
          localVaultReferences: summaryAfter.localVaultCount,
          imgbbReferences: summaryAfter.imgbbCount,
          migratedLocalCount,
          missingLocalCount,
          repairedPhotoDriftCount,
          imagekitFilesCount: remoteFiles.length,
          orphanedFilesCount: Math.max(0, orphanedFiles.length - purgedOrphansCount),
          purgedOrphansCount,
          orphanedSample:
            purgedOrphansCount > 0
              ? []
              : orphanedFiles.slice(0, 12).map((f) => ({
                fileId: f.fileId,
                name: f.name,
                filePath: f.filePath,
                url: f.url,
              })),
        };

        res.json(report);
      } catch (err) {
        console.error('Media sync error:', err);
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Failed to synchronize ImageKit.io media.',
        });
      }
    }
  );
}
