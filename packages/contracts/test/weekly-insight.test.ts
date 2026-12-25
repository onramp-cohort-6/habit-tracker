const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { z } = require('zod');
const {
  weeklyInsightOutputSchema,
  weeklyInsightPromptContextSchema,
} = require('../dist/index.js');

describe('weekly insight contracts', () => {
  const context = {
    weekStartDate: '2026-12-14',
    periodStart: '2026-12-14',
    periodEnd: '2026-12-20',
    areaCompletionRates: { career: 80, health: 75, social: 42, learning: 60 },
    weakestLifeArea: 'social',
    activeStreaks: [{ lifeArea: 'health', count: 3, unit: 'days' }],
  };

  it('accepts aggregate contexts and rejects titles, notes, names, and emails', () => {
    assert.equal(
      weeklyInsightPromptContextSchema.safeParse(context).success,
      true,
    );
    for (const field of ['notes', 'name', 'email', 'title']) {
      assert.equal(
        weeklyInsightPromptContextSchema.safeParse({
          ...context,
          [field]: 'private',
        }).success,
        false,
      );
      assert.equal(
        weeklyInsightPromptContextSchema.safeParse({
          ...context,
          activeStreaks: [{ ...context.activeStreaks[0], [field]: 'private' }],
        }).success,
        false,
      );
    }
  });

  it('bounds paragraphs to 2–4 sentences with no line breaks', () => {
    for (const count of [2, 3, 4])
      assert.equal(
        weeklyInsightOutputSchema.safeParse({
          weakestLifeArea: 'social',
          summaryParagraph: Array(count).fill('Take one small step.').join(' '),
        }).success,
        true,
      );
    for (const summaryParagraph of [
      'One sentence.',
      Array(5).fill('Take a small step.').join(' '),
      'One sentence.\nAnother sentence.',
      'x'.repeat(1201),
    ])
      assert.equal(
        weeklyInsightOutputSchema.safeParse({
          weakestLifeArea: 'social',
          summaryParagraph,
        }).success,
        false,
      );
    assert.equal(
      weeklyInsightOutputSchema.safeParse({
        weakestLifeArea: 'social',
        summaryParagraph: 'Your completion was 42.5%. Try a small step.',
      }).success,
      true,
    );
  });

  it('still produces a structured-output JSON schema', () => {
    assert.equal(z.toJSONSchema(weeklyInsightOutputSchema).type, 'object');
  });
});
