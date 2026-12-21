import { HydrationBoundary } from '@tanstack/react-query';
import { FaqSection } from '../../components/FaqSection.tsx';
import { Hero, HeroLifecycle } from '../../components/Hero.tsx';
import { HomeHighlights } from '../../components/HomeHighlights.tsx';
import { HomeNoticeBoardSection } from '../../components/HomeNoticeBoardSection.tsx';
import { HowItWorks } from '../../components/HowItWorks.tsx';
import { MembershipChecklistSection } from '../../components/MembershipChecklistSection.tsx';
import { loadFundConfigOnly } from '../../server/database.ts';
import { prefetchHomePageState } from '../../server/serverSideData.ts';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const [dehydratedState, fundConfig] = await Promise.all([
    prefetchHomePageState(),
    loadFundConfigOnly().catch(() => null),
  ]);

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
                    monthlyContributionAmount: fundConfig.monthlyContributionAmount,
                    maxLoanAmount: fundConfig.maxLoanAmount,
                    maxInstallmentMonths: fundConfig.maxInstallmentMonths,
                    currency: fundConfig.currency,
                  }
                : undefined
            }
          />
        </section>

        <HomeNoticeBoardSection embedded />

        <HeroLifecycle embedded />

        <section id="charter-guide" className="scroll-mt-2">
          <HomeHighlights />
        </section>

        <section id="how-it-works" className="scroll-mt-2">
          <HowItWorks embedded />
        </section>

        <section id="application-checklist" className="scroll-mt-2">
          <MembershipChecklistSection embedded />
        </section>

        <FaqSection embedded />
      </div>
    </HydrationBoundary>
  );
}
