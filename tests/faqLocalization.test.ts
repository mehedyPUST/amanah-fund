import { describe, expect, it } from 'vitest';
import type { FaqItem } from '../src/types/coop.ts';
import {
  createDefaultFaqs,
  enrichFaqDefaults,
  getLocalizedFaqText,
  sortFaqItems,
} from '../src/utils/faqDefaults.ts';

describe('FAQ bilingual localization', () => {
  it('includes non-empty Bangla question, answer, and articleRef for every default FAQ seed', () => {
    const defaults = createDefaultFaqs();
    expect(defaults.length).toBeGreaterThanOrEqual(10);

    for (const item of defaults) {
      expect(item.question.trim().length).toBeGreaterThan(10);
      expect(item.answer.trim().length).toBeGreaterThan(20);
      expect(item.questionBn?.trim().length).toBeGreaterThan(10);
      expect(item.answerBn?.trim().length).toBeGreaterThan(20);
      expect(item.articleRefBn?.trim().length).toBeGreaterThan(2);
    }
  });

  it('enriches legacy seeded FAQ objects missing Bangla fields via sortFaqItems and enrichFaqDefaults', () => {
    const legacyItem: FaqItem = {
      id: 'faq-qard-hasan-limits',
      category: 'loans',
      articleRef: 'Article 09',
      question: 'How much Qard Hasan financing can I borrow and can I hold multiple loans?',
      answer: 'Every Qard Hasan loan carries strictly 0% interest.',
      sortOrder: 6,
      createdAt: '2026-01-01T00:00:00.000Z',
    };

    const enriched = enrichFaqDefaults(legacyItem);
    expect(enriched.questionBn).toBeTruthy();
    expect(enriched.answerBn).toBeTruthy();
    expect(enriched.articleRefBn).toBe('ধারা ০৯');

    const sorted = sortFaqItems([legacyItem]);
    expect(sorted[0]?.answerBn).toContain('০%');
  });

  it('returns Bangla fields when locale is bn and preserves custom admin edits', () => {
    const customItem: FaqItem = {
      id: 'faq-custom-1',
      category: 'governance',
      articleRef: 'Article 22',
      articleRefBn: 'ধারা ২২',
      question: 'Who keeps digital records?',
      questionBn: 'ডিজিটাল নথি কে সংরক্ষণ করেন?',
      answer: 'The Accounting Committee maintains verified records.',
      answerBn: 'হিসাব কমিটি যাচাইকৃত নথি সংরক্ষণ করে।',
      createdAt: '2026-02-01T00:00:00.000Z',
    };

    expect(getLocalizedFaqText(customItem, 'bn')).toEqual({
      question: 'ডিজিটাল নথি কে সংরক্ষণ করেন?',
      answer: 'হিসাব কমিটি যাচাইকৃত নথি সংরক্ষণ করে।',
      articleRef: 'ধারা ২২',
    });

    expect(getLocalizedFaqText(customItem, 'en')).toEqual({
      question: 'Who keeps digital records?',
      answer: 'The Accounting Committee maintains verified records.',
      articleRef: 'Article 22',
    });
  });

  it('falls back cleanly to English when a custom FAQ has no Bangla translation yet', () => {
    const englishOnlyCustom: FaqItem = {
      id: 'faq-custom-en-only',
      category: 'fund',
      articleRef: 'Charter Policy',
      question: 'What is the custom policy?',
      answer: 'Custom policy answer here.',
      createdAt: '2026-02-01T00:00:00.000Z',
    };

    expect(getLocalizedFaqText(englishOnlyCustom, 'bn')).toEqual({
      question: 'What is the custom policy?',
      answer: 'Custom policy answer here.',
      articleRef: 'Charter Policy',
    });
  });
});
