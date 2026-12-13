import type { AppLocale } from '../i18n/config.ts';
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
  articleRefBn: string;
  question: string;
  questionBn: string;
  answer: string;
  answerBn: string;
  sortOrder: number;
}> = [
  {
    id: 'faq-kyc-application',
    category: 'membership',
    articleRef: 'Articles 03–04',
    articleRefBn: 'ধারা ০৩–০৪',
    sortOrder: 1,
    question: 'How do I apply for membership and what documents are required?',
    questionBn: 'সদস্যপদের জন্য কীভাবে আবেদন করব এবং কী কী কাগজপত্র প্রয়োজন?',
    answer:
      'Prospective members apply by submitting the designated form with 1 portrait photo, National ID copies for both the applicant and nominee(s), and a non-refundable BDT 200 fee credited to the Misc Expense Fund (Article 6). Primarily campus members join; external acquaintances require 75% total member approval alongside Article 3.3 qualifications.',
    answerBn:
      'আগ্রহী সদস্যদের নির্ধারিত আবেদন ফরমের সাথে ১ কপি পাসপোর্ট/পোর্ট্রেট ছবি, আবেদনকারী ও নমিনি(দের) জাতীয় পরিচয়পত্রের কপি এবং অফেরতযোগ্য ২০০ টাকা জমা দিতে হবে, যা বিবিধ খরচ তহবিলে (ধারা ৬) জমা হয়। প্রধানত ক্যাম্পাস পরিচিতরাই সদস্য হতে পারেন; বাইরের পরিচিতদের ক্ষেত্রে ধারা ৩.৩-এর যোগ্যতাসহ মোট সদস্যের ৭৫% অনুমোদন প্রয়োজন।',
  },
  {
    id: 'faq-member-cap',
    category: 'membership',
    articleRef: 'Article 04',
    articleRefBn: 'ধারা ০৪',
    sortOrder: 2,
    question: 'Why is the group capped at 20 shares and when does enrollment close?',
    questionBn: 'সদস্য ও শেয়ার সংখ্যা কেন ২০টিতে সীমাবদ্ধ এবং নতুন সদস্য ভর্তি কবে বন্ধ হবে?',
    answer:
      'The platform operates on a strict 20-member and 20-share ceiling for the 2027–2036 term to preserve accountability and mutual trust. New member enrollment closes in July 2027, and anyone joining by that deadline must settle all prior months’ dues in full. Any extension after December 2036 is decided unanimously.',
    answerBn:
      'পারস্পরিক আস্থা ও জবাবদিহিতা বজায় রাখতে ২০২৭–২০৩৬ মেয়াদের জন্য প্ল্যাটফর্মটি সর্বোচ্চ ২০ জন সদস্য ও ২০টি শেয়ারের সীমায় পরিচালিত হয়। নতুন সদস্য ভর্তি ২০২৭ সালের জুলাই মাসে বন্ধ হবে এবং এই সময়ের মধ্যে যোগদানকারী প্রত্যেককে পূর্ববর্তী সকল মাসের বকেয়া সম্পূর্ণ পরিশোধ করতে হবে। ডিসেম্বর ২০৩৬-এর পর মেয়াদ বাড়ানো হবে কি না তা সর্বসম্মত সিদ্ধান্তে নির্ধারিত হবে।',
  },
  {
    id: 'faq-monthly-contribution',
    category: 'fund',
    articleRef: 'Articles 05–06',
    articleRefBn: 'ধারা ০৫–০৬',
    sortOrder: 3,
    question: 'What is the monthly contribution amount and how are payment rails handled?',
    questionBn: 'মাসিক চাঁদার পরিমাণ কত এবং টাকা জমার মাধ্যম কীভাবে পরিচালিত হয়?',
    answer:
      'Each share contributes BDT 3,000 monthly, due by the 10th of every month via the designated joint bank account (deposit slip copy sent to the Accounting Committee; original retained by the member). If a member uses Mobile Financial Services (bKash/Nagad/Rocket), any extra MFS transaction charge is borne personally by that member. Increases to monthly savings are reviewed only in June & December meetings and require 75% member consent.',
    answerBn:
      'প্রতি শেয়ারের বিপরীতে মাসিক ৩,০০০ টাকা প্রতি মাসের ১০ তারিখের মধ্যে নির্ধারিত যৌথ ব্যাংক হিসাবে জমা দিতে হয় (জমা স্লিপের কপি হিসাব কমিটিকে পাঠাতে হবে এবং মূল রসিদ সদস্যের কাছে সংরক্ষিত থাকবে)। কোনো সদস্য মোবাইল ব্যাংকিং (বিকাশ/নগদ/রকেট) ব্যবহার করলে অতিরিক্ত লেনদেন চার্জ সেই সদস্যকে নিজ দায়িত্বে বহন করতে হবে। মাসিক সঞ্চয় বৃদ্ধির প্রস্তাব কেবল জুন ও ডিসেম্বরের সভায় পর্যালোচনা করা হয় এবং এতে ৭৫% সদস্যের সম্মতি প্রয়োজন হয়।',
  },
  {
    id: 'faq-banking-zakat',
    category: 'fund',
    articleRef: 'Articles 06–07',
    articleRefBn: 'ধারা ০৬–০৭',
    sortOrder: 4,
    question: 'How are joint bank accounts operated and who handles Zakat or bank charges?',
    questionBn: 'যৌথ ব্যাংক হিসাব কীভাবে পরিচালিত হয় এবং যাকাত ও ব্যাংক চার্জ কে বহন করে?',
    answer:
      'Savings are held in a joint bank account (Current Account preferred) with 3 Account Holders using chequebooks only—never banking apps or ATM/debit cards. Bank maintenance fees are shared equally from the main joint account. Any incidental bank interest is spent per Islamic scholars’ guidance, and Zakat on personal savings is each member’s own responsibility.',
    answerBn:
      'সঞ্চয়সমূহ ৩ জন অ্যাকাউন্ট হোল্ডারের পরিচালনায় যৌথ ব্যাংক হিসাবে (চলতি হিসাব অগ্রাধিকারপ্রাপ্ত) সংরক্ষিত থাকে এবং লেনদেন শুধুমাত্র চেকবইয়ের মাধ্যমে হয়—কখনোই ব্যাংকিং অ্যাপ বা এটিএম/ডেবিট কার্ড ব্যবহৃত হয় না। ব্যাংকের বার্ষিক বা রক্ষণাবেক্ষণ চার্জ মূল যৌথ তহবিল থেকে সমভাবে বহন করা হয়। অনিচ্ছাকৃত কোনো ব্যাংক সুদ অর্জিত হলে তা আলেমদের পরামর্শ অনুযায়ী ব্যয় করা হয় এবং নিজ সঞ্চয়ের যাকাত আদায় প্রত্যেক সদস্যের ব্যক্তিগত দায়িত্ব।',
  },
  {
    id: 'faq-arrears-policy',
    category: 'fund',
    articleRef: 'Article 10.3–10.4',
    articleRefBn: 'ধারা ১০.৩–১০.৪',
    sortOrder: 5,
    question: 'What happens if a member misses multiple monthly contributions?',
    questionBn: 'কোনো সদস্য একাধিক মাসের সঞ্চয় কিস্তি বকেয়া রাখলে কী ব্যবস্থা নেওয়া হয়?',
    answer:
      'Three unpaid monthly dues result in cancellation, with a 2-month window to reinstate by settling all arrears plus a BDT 200 fee and a Re-joining form. Seven consecutive unpaid months result in permanent cancellation unless the member submits a formal written pledge respecting the constitution, pays all arrears in full, and receives Shura approval.',
    answerBn:
      'টানা তিন মাসের সঞ্চয় বকেয়া থাকলে সদস্যপদ বাতিল হয়ে যায়; তবে সকল বকেয়া, ২০০ টাকা ফি এবং পুনরায় যোগদান ফরম জমা দিয়ে ২ মাসের মধ্যে সদস্যপদ পুনর্বহালের সুযোগ থাকে। পরপর সাত মাস বকেয়া থাকলে সদস্যপদ স্থায়ীভাবে বাতিল বলে গণ্য হয়—তবে গঠনতন্ত্র মেনে চলার লিখিত অঙ্গীকারনামা জমা দিয়ে, সম্পূর্ণ বকেয়া পরিশোধ ও শূরা কমিটির অনুমোদন সাপেক্ষে পুনঃবিবেচনা করা যেতে পারে।',
  },
  {
    id: 'faq-qard-hasan-limits',
    category: 'loans',
    articleRef: 'Article 09',
    articleRefBn: 'ধারা ০৯',
    sortOrder: 6,
    question: 'How much Qard Hasan financing can I borrow and can I hold multiple loans?',
    questionBn: 'কর্জে হাসানা ঋণ সর্বোচ্চ কত পাওয়া যায় এবং একসাথে একাধিক ঋণ নেওয়া যায় কি?',
    answer:
      'Every Qard Hasan loan carries strictly 0% interest. Starting January 2027, eligible members may borrow up to BDT 50,000 per share or 75% of accumulated savings—whichever is lower—repayable in up to 10 monthly installments (scaled within the final 10 months of 2036). Only 1 active Qard Hasan per member is allowed at a time; a new request can only be filed after full repayment of the existing loan.',
    answerBn:
      'প্রতিটি কর্জে হাসানা ঋণ সম্পূর্ণ ০% সুদমুক্ত। ২০২৭ সালের জানুয়ারি থেকে যোগ্য সদস্যরা শেয়ারপ্রতি সর্বোচ্চ ৫০,০০০ টাকা অথবা মোট জমানো সঞ্চয়ের ৭৫%—এই দুইয়ের মধ্যে যেটি কম, সেই পরিমাণ ঋণ নিতে পারবেন এবং তা সর্বোচ্চ ১০টি মাসিক কিস্তিতে পরিশোধযোগ্য (২০৩৬ সালের শেষ ১০ মাসে মেয়াদ অনুযায়ী সমন্বিত হবে)। একজন সদস্য এক সময়ে কেবল ১টি চলমান কর্জে হাসানা রাখতে পারবেন; আগের ঋণ সম্পূর্ণ পরিশোধের পরই নতুন আবেদন করা যাবে।',
  },
  {
    id: 'faq-loan-voting',
    category: 'loans',
    articleRef: 'Articles 09 & 13',
    articleRefBn: 'ধারা ০৯ ও ১৩',
    sortOrder: 7,
    question: 'How are Qard Hasan loan requests approved and disbursed?',
    questionBn: 'কর্জে হাসানা ঋণের আবেদন কীভাবে অনুমোদিত ও বিতরণ করা হয়?',
    answer:
      'Written applications are submitted to the 5-member Shura Committee, processed subject to uncommitted cash liquidity in FIFO queue order (unless Shura prioritizes an emergency), and published with active/pending counts by the 6th of each month. In extreme emergencies within Article 9.1 limits, if all 5 Shura members unanimously agree, funds may be issued via cheque signed by 2 Account Holders.',
    answerBn:
      'লিখিত আবেদন ৫ সদস্যের শূরা কমিটির নিকট জমা দিতে হয়। তহবিলের অপরিশোধিত বা মুক্ত নগদ তারল্যের ভিত্তিতে আবেদনের ক্রমানুসারে (FIFO) আবেদনগুলো যাচাই হয় (জরুরি প্রয়োজনে শূরা অগ্রাধিকার দিতে পারে) এবং চলমান ও অপেক্ষমাণ ঋণের সংখ্যা প্রতি মাসের ৬ তারিখে প্রকাশ করা হয়। ধারা ৯.১-এর সীমার মধ্যে চরম জরুরি অবস্থায় শূরা কমিটির ৫ জন সদস্যই সর্বসম্মত হলে ২ জন অ্যাকাউন্ট হোল্ডারের স্বাক্ষরিত চেকে অর্থ প্রদান করা যায়।',
  },
  {
    id: 'faq-security-custody',
    category: 'governance',
    articleRef: 'Articles 13–16',
    articleRefBn: 'ধারা ১৩–১৬',
    sortOrder: 8,
    question: 'How are committees structured, rotated, and audited?',
    questionBn: 'কমিটিসমূহ কীভাবে গঠিত, আবর্তিত ও নিরীক্ষিত (অডিট) হয়?',
    answer:
      'A 5-member Shura Committee and a 4-member Savings Accounts Committee (both including the SMS-receiving Account Holder) serve 1-year terms rotating each December (Account Holders change only via 75% vote). Bank statements and per-member ledgers are shared by the 15th monthly, general meetings convene on the 18th, and two outside members conduct an annual audit every December.',
    answerBn:
      '৫ সদস্যের শূরা কমিটি এবং ৪ সদস্যের সঞ্চয় হিসাব কমিটি (উভয় কমিটিতে এসএমএস-প্রাপ্ত অ্যাকাউন্ট হোল্ডার অন্তর্ভুক্ত থাকেন) ১ বছর মেয়াদে দায়িত্ব পালন করেন এবং প্রতি ডিসেম্বর মাসে আবর্তিত হন (অ্যাকাউন্ট হোল্ডার পরিবর্তন কেবল ৭৫% ভোটে সম্ভব)। প্রতি মাসের ১৫ তারিখের মধ্যে ব্যাংক স্টেটমেন্ট ও সদস্যভিত্তিক হিসাব বিবরণী শেয়ার করা হয়, ১৮ তারিখে সাধারণ সভা অনুষ্ঠিত হয় এবং প্রতি ডিসেম্বরে বাইরের দুইজন সদস্য বার্ষিক অডিট সম্পন্ন করেন।',
  },
  {
    id: 'faq-halal-ventures',
    category: 'governance',
    articleRef: 'Articles 08, 15 & 19–21',
    articleRefBn: 'ধারা ০৮, ১৫ ও ১৯–২১',
    sortOrder: 9,
    question: 'What quorum is required for investments, amendments, and VISION-36 goals?',
    questionBn: 'বিনিয়োগ, গঠনতন্ত্র সংশোধন এবং ভিশন-৩৬ লক্ষ্যের জন্য কত শতাংশ সম্মতি প্রয়োজন?',
    answer:
      'All Halal investments, land purchases/sales, construction starts, savings increases, external admissions, and constitution amendments require at least 75% consent of total members (15 of 20; written or verified digital absentee consent allowed). Under VISION-36, the platform targets 1 land share per member share within 10 years alongside long-term educational and residential goals as capacity permits.',
    answerBn:
      'সকল হালাল বিনিয়োগ, জমি ক্রয়-বিক্রয়, নির্মাণ কাজ শুরু, মাসিক সঞ্চয় বৃদ্ধি, বাইরের সদস্য ভর্তি এবং গঠনতন্ত্র সংশোধনের জন্য মোট সদস্যের ন্যূনতম ৭৫% সম্মতি (২০ জনের মধ্যে ১৫ জন; লিখিত বা যাচাইকৃত ডিজিটাল অনুপস্থিত সম্মতি গ্রহণযোগ্য) প্রয়োজন। ভিশন-৩৬ পরিকল্পনার আওতায় ১০ বছরের মধ্যে প্রতি শেয়ারের বিপরীতে ১টি জমির শেয়ার অর্জনসহ সক্ষমতা অনুযায়ী দীর্ঘমেয়াদি শিক্ষামূলক ও আবাসিক প্রকল্প বাস্তবায়নের লক্ষ্য নির্ধারিত রয়েছে।',
  },
  {
    id: 'faq-exit-transfer',
    category: 'membership',
    articleRef: 'Articles 10.1–10.2 & 11',
    articleRefBn: 'ধারা ১০.১–১০.২ ও ১১',
    sortOrder: 10,
    question: 'Can a member withdraw early or transfer their cooperative share?',
    questionBn: 'কোনো সদস্য কি মেয়াদপূর্তির আগে অব্যাহতি নিতে বা শেয়ার হস্তান্তর করতে পারেন?',
    answer:
      'Voluntary exit before the first investment requires Shura review of reasonable cause, with savings refunded at least 12 months after the application date. After the first investment, members may transfer shares to a qualified acquaintance or fellow member (prioritizing fewer-share holders), or settle from the fund at the 6-monthly Board valuation. Voluntary exit cannot be undone to rejoin a second time.',
    answerBn:
      'প্রথম বিনিয়োগের পূর্বে স্বেচ্ছায় অব্যাহতি নিতে চাইলে যুক্তিসংগত কারণ শূরা কমিটির পর্যালোচনা সাপেক্ষে অনুমোদিত হয় এবং আবেদনের তারিখ থেকে অন্তত ১২ মাস পর সঞ্চিত অর্থ ফেরত দেওয়া হয়। প্রথম বিনিয়োগের পর সদস্যরা যোগ্য পরিচিত বা সহ-সদস্যের কাছে (কম শেয়ারধারীদের অগ্রাধিকার দিয়ে) শেয়ার হস্তান্তর করতে পারেন অথবা বোর্ডের ৬-মাসিক মূল্যায়ন অনুযায়ী তহবিল থেকে নিষ্পত্তি করতে পারেন। স্বেচ্ছায় অব্যাহতি নিলে পরবর্তীতে দ্বিতীয়বার পুনরায় যোগদান করা যায় না।',
  },
];

export const DEFAULT_FAQ_BY_ID: ReadonlyMap<string, (typeof DEFAULT_FAQ_SEED)[number]> = new Map(
  DEFAULT_FAQ_SEED.map((item) => [item.id, item])
);

const LEGACY_FAQ_BN_BY_QUESTION: ReadonlyMap<
  string,
  { articleRefBn: string; questionBn: string; answerBn: string }
> = new Map([
  [
    'How are BDT 50 late fees handled to remain strictly Shariah-compliant?',
    {
      articleRefBn: 'ধারা ১০(গ) ও ১২(গ)',
      questionBn: 'শরিয়াহ সম্মতি বজায় রাখতে ৫০ টাকা বিলম্ব ফি কীভাবে পরিচালনা করা হয়?',
      answerBn:
        'বিলম্বিত মাসিক সঞ্চয় বা বকেয়া ঋণের কিস্তির জন্য নির্ধারিত ৫০ টাকা প্রশাসনিক জরিমানা কখনোই সদস্যের মূলধন, মুনাফা বা ঋণের আসলের সাথে যোগ করা হয় না। সমস্ত বিলম্ব ফি একটি পৃথক সাদাকাহ (দান) খতিয়ানে সংরক্ষিত থাকে এবং বার্ষিক হিসাব সমাপনের পর প্রতি জানুয়ারি মাসে স্বচ্ছভাবে দাতব্য খাতে বিতরণ করা হয়।',
    },
  ],
]);

export function enrichFaqDefaults(item: FaqItem): FaqItem {
  const legacyBn = LEGACY_FAQ_BN_BY_QUESTION.get((item.question || '').trim());
  const seed = DEFAULT_FAQ_BY_ID.get(item.id);
  const fallbackBn = legacyBn || seed;
  if (!fallbackBn) return item;
  const questionBn = item.questionBn?.trim() || fallbackBn.questionBn;
  const answerBn = item.answerBn?.trim() || fallbackBn.answerBn;
  const articleRefBn = item.articleRefBn?.trim() || fallbackBn.articleRefBn;
  if (
    item.questionBn === questionBn &&
    item.answerBn === answerBn &&
    item.articleRefBn === articleRefBn
  ) {
    return item;
  }
  return {
    ...item,
    articleRefBn,
    questionBn,
    answerBn,
  };
}

export function getLocalizedFaqText(
  item: FaqItem,
  locale: AppLocale
): { question: string; answer: string; articleRef: string } {
  if (locale === 'bn') {
    const legacyBn = LEGACY_FAQ_BN_BY_QUESTION.get((item.question || '').trim());
    const seed = DEFAULT_FAQ_BY_ID.get(item.id);
    const fallbackBn = legacyBn || seed;
    return {
      question: item.questionBn?.trim() || fallbackBn?.questionBn || item.question,
      answer: item.answerBn?.trim() || fallbackBn?.answerBn || item.answer,
      articleRef: item.articleRefBn?.trim() || fallbackBn?.articleRefBn || item.articleRef || '',
    };
  }
  return {
    question: item.question,
    answer: item.answer,
    articleRef: item.articleRef || '',
  };
}

export function createDefaultFaqs(nowIso = '2026-01-01T00:00:00.000Z'): FaqItem[] {
  return DEFAULT_FAQ_SEED.map((item) => ({
    ...item,
    createdAt: nowIso,
    updatedAt: nowIso,
    updatedBy: 'System',
  }));
}

export function sortFaqItems(items: FaqItem[]): FaqItem[] {
  return items
    .map(enrichFaqDefaults)
    .sort((a, b) => {
      const orderA = typeof a.sortOrder === 'number' ? a.sortOrder : Number.MAX_SAFE_INTEGER;
      const orderB = typeof b.sortOrder === 'number' ? b.sortOrder : Number.MAX_SAFE_INTEGER;
      if (orderA !== orderB) return orderA - orderB;
      return (a.createdAt || '').localeCompare(b.createdAt || '');
    });
}
