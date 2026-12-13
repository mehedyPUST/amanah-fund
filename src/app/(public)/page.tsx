import { HydrationBoundary } from '@tanstack/react-query';
import { FAQSection } from '../../components/FAQSection.tsx';
import { Hero, HeroLifecycle } from '../../components/Hero.tsx';
import { HomeHighlights } from '../../components/HomeHighlights.tsx';
import { HomeNoticeBoardSection } from '../../components/HomeNoticeBoardSection.tsx';
import { HowItWorks } from '../../components/HowItWorks.tsx';
import { MembershipChecklistSection } from '../../components/MembershipChecklistSection.tsx';
import { prefetchHomePageState } from '../../server/ssrData.ts';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const dehydratedState = await prefetchHomePageState();

  return (
    <HydrationBoundary state={dehydratedState}>
      <div className="space-y-7 sm:space-y-10">
        <section id="overview" className="scroll-mt-2">
          <Hero includeLifecycle={false} embedded />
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

        <FAQSection embedded />
      </div>
    </HydrationBoundary>
  );
}
