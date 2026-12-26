import { HydrationBoundary } from '@tanstack/react-query';
import { FaqSection } from '../../components/public/FaqSection.tsx';
import { Hero, HeroLifecycle } from '../../components/public/Hero.tsx';
import { HomeHighlights } from '../../components/public/HomeHighlights.tsx';
import { HomeNoticeBoardSection } from '../../components/public/HomeNoticeBoardSection.tsx';
import { HowItWorks } from '../../components/public/HowItWorks.tsx';
import { LiveTrustCounters } from '../../components/public/LiveTrustCounters.tsx';
import { MembershipChecklistSection } from '../../components/public/MembershipChecklistSection.tsx';
import { loadDatabaseState, loadFundConfigOnly } from '../../server/database.ts';
import { prefetchHomePageState } from '../../server/serverSideData.ts';
import { isAdminOnlyUser } from '../../utils/roles.ts';

export const dynamic = 'force-dynamic';

function parseYearFromIso(iso?: string, fallback = 2036): number {
  const m = iso?.match(/^(\d{4})/);
  return m ? Number(m[1]) : fallback;
}

export default async function HomePage() {
  const [dehydratedState, fundConfig, dbState] = await Promise.all([
    prefetchHomePageState(),
    loadFundConfigOnly().catch(() => null),
    loadDatabaseState().catch(() => null),
  ]);

  const activeMembersCount = dbState
    ? dbState.users.filter((u) => u.status === 'active' && !isAdminOnlyUser(u)).length
    : 0;
  const repaidLoansCount = dbState
    ? dbState.loans.filter((l) => l.status === 'repaid').length
    : 0;
  const startYear = parseYearFromIso(fundConfig?.projectStartDate, 2027);
  const maturityYear = parseYearFromIso(fundConfig?.maturityDate, 2036);
  const termYears = Math.max(1, maturityYear - startYear);
  const maxMembersCap = fundConfig?.maxMembersCap ?? 20;

  return (
    <HydrationBoundary state={dehydratedState}>
      <div className="space-y-8 sm:space-y-12">
        <section id="overview" className="scroll-mt-2">
          <Hero
            includeLifecycle={false}
            embedded
            publicTerms={
              fundConfig
                ? {
                    fundName: fundConfig.fundName,
                    monthlyContributionAmount: fundConfig.monthlyContributionAmount,
                    maxLoanAmount: fundConfig.maxLoanAmount,
                    maxInstallmentMonths: fundConfig.maxInstallmentMonths,
                    currency: fundConfig.currency,
                    maxMembersCap: fundConfig.maxMembersCap,
                    voteThresholdNumerator: fundConfig.voteThresholdNumerator,
                    voteThresholdDenominator: fundConfig.voteThresholdDenominator,
                    projectStartDate: fundConfig.projectStartDate,
                    maturityDate: fundConfig.maturityDate,
                    monthlyDueDay: fundConfig.monthlyDueDay,
                  }
                : undefined
            }
          />
        </section>

        <LiveTrustCounters
          activeMembersCount={activeMembersCount}
          maxMembersCap={maxMembersCap}
          repaidLoansCount={repaidLoansCount}
          charterArticlesCount={22}
          maturityYear={maturityYear}
          termYears={termYears}
        />

        <HomeNoticeBoardSection embedded />

        <HeroLifecycle embedded />

        <section id="charter-guide" className="scroll-mt-2">
          <HomeHighlights />
        </section>

        <section id="how-it-works" className="scroll-mt-2">
          <HowItWorks embedded />
        </section>

        <section id="application-checklist" className="scroll-mt-2">
          <MembershipChecklistSection />
        </section>

        <FaqSection embedded />
      </div>
    </HydrationBoundary>
  );
}
