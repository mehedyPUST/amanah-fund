import type { FaqCategory, FaqItem } from '../types/coop.ts';

export type FaqFilterCategory = 'all' | FaqCategory;
export type FaqCardHue = 'emerald' | 'violet' | 'teal' | 'amber' | 'sky';

export const FAQ_CATEGORIES: Array<{ key: FaqFilterCategory; label: string }> = [
  { key: 'all', label: 'All Questions' },
  { key: 'membership', label: 'Membership' },
  { key: 'fund', label: 'Fund & Savings' },
  { key: 'loans', label: 'Qard Hasan' },
  { key: 'governance', label: 'Governance & Halal' },
];

export const FAQ_CATEGORY_META: Record<
  FaqCategory,
  { label: string; hue: FaqCardHue }
> = {
  membership: { label: 'Membership', hue: 'emerald' },
  fund: { label: 'Fund & Savings', hue: 'sky' },
  loans: { label: 'Qard Hasan', hue: 'amber' },
  governance: { label: 'Governance & Halal', hue: 'violet' },
};

export const FAQ_CARD_HUE_CYCLE: FaqCardHue[] = ['emerald', 'sky', 'violet', 'amber'];

const DEFAULT_FAQ_SEED: Array<{
  id: string;
  category: FaqCategory;
  articleRef: string;
  question: string;
  answer: string;
  sortOrder: number;
}> = [
  {
    id: 'faq-kyc-application',
    category: 'membership',
    articleRef: 'Articles 03–04',
    sortOrder: 1,
    question: 'How do I apply for membership and what documents are required?',
    answer:
      'Prospective members apply by submitting the designated form with 1 portrait photo, National ID copies for both the applicant and nominee(s), and a non-refundable BDT 200 fee credited to the Misc Expense Fund (Article 6). Primarily campus members join; external acquaintances require 75% total member approval alongside Article 3.3 qualifications.',
  },
  {
    id: 'faq-member-cap',
    category: 'membership',
    articleRef: 'Article 04',
    sortOrder: 2,
    question: 'Why is the group capped at 20 shares and when does enrollment close?',
    answer:
      'The platform operates on a strict 20-member and 20-share ceiling for the 2027–2036 term to preserve accountability and mutual trust. New member enrollment closes in July 2027, and anyone joining by that deadline must settle all prior months’ dues in full. Any extension after December 2036 is decided unanimously.',
  },
  {
    id: 'faq-monthly-contribution',
    category: 'fund',
    articleRef: 'Articles 05–06',
    sortOrder: 3,
    question: 'What is the monthly contribution amount and how are payment rails handled?',
    answer:
      'Each share contributes BDT 3,000 monthly, due by the 10th of every month via the designated joint bank account (deposit slip copy sent to the Accounting Committee; original retained by the member). If a member uses Mobile Financial Services (bKash/Nagad/Rocket), any extra MFS transaction charge is borne personally by that member. Increases to monthly savings are reviewed only in June & December meetings and require 75% member consent.',
  },
  {
    id: 'faq-banking-zakat',
    category: 'fund',
    articleRef: 'Articles 06–07',
    sortOrder: 4,
    question: 'How are joint bank accounts operated and who handles Zakat or bank charges?',
    answer:
      'Savings are held in a joint bank account (Current Account preferred) with 3 Account Holders using chequebooks only—never banking apps or ATM/debit cards. Bank maintenance fees are shared equally from the main joint account. Any incidental bank interest is spent per Islamic scholars’ guidance, and Zakat on personal savings is each member’s own responsibility.',
  },
  {
    id: 'faq-arrears-policy',
    category: 'fund',
    articleRef: 'Article 10.3–10.4',
    sortOrder: 5,
    question: 'What happens if a member misses multiple monthly contributions?',
    answer:
      'Three unpaid monthly dues result in cancellation, with a 2-month window to reinstate by settling all arrears plus a BDT 200 fee and a Re-joining form. Seven consecutive unpaid months result in permanent cancellation unless the member submits a formal written pledge respecting the constitution, pays all arrears in full, and receives Shura approval.',
  },
  {
    id: 'faq-qard-hasan-limits',
    category: 'loans',
    articleRef: 'Article 09',
    sortOrder: 6,
    question: 'How much Qard Hasan financing can I borrow and can I hold multiple loans?',
    answer:
      'Every Qard Hasan loan carries strictly 0% interest. Starting January 2027, eligible members may borrow up to BDT 50,000 per share or 75% of accumulated savings—whichever is lower—repayable in up to 10 monthly installments (scaled within the final 10 months of 2036). Only 1 active Qard Hasan per member is allowed at a time; a new request can only be filed after full repayment of the existing loan.',
  },
  {
    id: 'faq-loan-voting',
    category: 'loans',
    articleRef: 'Articles 09 & 13',
    sortOrder: 7,
    question: 'How are Qard Hasan loan requests approved and disbursed?',
    answer:
      'Written applications are submitted to the 5-member Shura Committee, processed subject to uncommitted cash liquidity in FIFO queue order (unless Shura prioritizes an emergency), and published with active/pending counts by the 6th of each month. In extreme emergencies within Article 9.1 limits, if all 5 Shura members unanimously agree, funds may be issued via cheque signed by 2 Account Holders.',
  },
  {
    id: 'faq-security-custody',
    category: 'governance',
    articleRef: 'Articles 13–16',
    sortOrder: 8,
    question: 'How are committees structured, rotated, and audited?',
    answer:
      'A 5-member Shura Committee and a 4-member Savings Accounts Committee (both including the SMS-receiving Account Holder) serve 1-year terms rotating each December (Account Holders change only via 75% vote). Bank statements and per-member ledgers are shared by the 15th monthly, general meetings convene on the 18th, and two outside members conduct an annual audit every December.',
  },
  {
    id: 'faq-halal-ventures',
    category: 'governance',
    articleRef: 'Articles 08, 15 & 19–21',
    sortOrder: 9,
    question: 'What quorum is required for investments, amendments, and VISION-36 goals?',
    answer:
      'All Halal investments, land purchases/sales, construction starts, savings increases, external admissions, and constitution amendments require at least 75% consent of total members (15 of 20; written or verified digital absentee consent allowed). Under VISION-36, the platform targets 1 land share per member share within 10 years alongside long-term educational and residential goals as capacity permits.',
  },
  {
    id: 'faq-exit-transfer',
    category: 'membership',
    articleRef: 'Articles 10.1–10.2 & 11',
    sortOrder: 10,
    question: 'Can a member withdraw early or transfer their cooperative share?',
    answer:
      'Voluntary exit before the first investment requires Shura review of reasonable cause, with savings refunded at least 12 months after the application date. After the first investment, members may transfer shares to a qualified acquaintance or fellow member (prioritizing fewer-share holders), or settle from the fund at the 6-monthly Board valuation. Voluntary exit cannot be undone to rejoin a second time.',
  },
];

export function createDefaultFaqs(nowIso = '2026-01-01T00:00:00.000Z'): FaqItem[] {
  return DEFAULT_FAQ_SEED.map((item) => ({
    ...item,
    createdAt: nowIso,
    updatedAt: nowIso,
    updatedBy: 'System',
  }));
}

export function sortFaqItems(items: FaqItem[]): FaqItem[] {
  return [...items].sort((a, b) => {
    const orderA = typeof a.sortOrder === 'number' ? a.sortOrder : Number.MAX_SAFE_INTEGER;
    const orderB = typeof b.sortOrder === 'number' ? b.sortOrder : Number.MAX_SAFE_INTEGER;
    if (orderA !== orderB) return orderA - orderB;
    return (a.createdAt || '').localeCompare(b.createdAt || '');
  });
}
