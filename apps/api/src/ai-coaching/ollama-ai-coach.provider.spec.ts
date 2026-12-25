import { ConfigService } from '@nestjs/config';
import {
  lifeAreaKeySchema,
  ollamaChatRequestSchema,
  recommendationSetSchema,
  type RecommendationPromptContext,
} from '@repo/contracts';
import { OllamaAiCoachProvider } from './ollama-ai-coach.provider';

describe('OllamaAiCoachProvider', () => {
  const originalFetch = global.fetch;
  const fetchMock = jest.fn<Promise<Response>, Parameters<typeof fetch>>();
  const provider = new OllamaAiCoachProvider(
    new ConfigService({
      OLLAMA_BASE_URL: 'http://localhost:11434/',
      OLLAMA_MODEL: 'qwen3.5:4b',
      OLLAMA_TIMEOUT_MS: 60000,
    }),
  );
  const context = {
    weekStartDate: '2026-12-14',
    periodStart: '2026-12-08',
    periodEnd: '2026-12-14',
    areaCompletionRates: { career: 80, health: 75, social: 30, learning: 60 },
    weakestLifeArea: 'social' as const,
    activeStreaks: [],
  };
  const recommendationContext: RecommendationPromptContext = {
    profile: {
      age: 28,
      jobTitle: 'Designer',
      goals: ['Read more'],
      stressLevel: 4,
      sleepHours: 7,
    },
    activeHabitTitles: [],
    dismissedTitles: [],
  };
  const recommendations = recommendationSetSchema.parse({
    recommendations: Object.fromEntries(
      lifeAreaKeySchema.options.map((area) => [
        area,
        Array.from({ length: 3 }, (_, index) => ({
          title: `${area} habit ${index + 1}`,
          rationale: 'Start with one small action.',
          frequency: { frequencyType: 'DAILY', frequencyConfig: {} },
        })),
      ]),
    ),
  });

  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock;
  });
  afterAll(() => {
    global.fetch = originalFetch;
  });

  it('sends a structured JSON schema and validates the result', async () => {
    const output = {
      weakestLifeArea: 'social',
      summaryParagraph:
        'Your social completion was 30% over the past seven days. Try one small social habit this week.',
    };
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({ message: { content: JSON.stringify(output) } }),
      ),
    );
    await expect(provider.generateWeeklyInsight(context)).resolves.toEqual(
      output,
    );
    const [url, options] = fetchMock.mock.lastCall!;
    expect(url).toBe('http://localhost:11434/api/chat');
    if (typeof options?.body !== 'string')
      throw new Error('Expected JSON body');
    const body = ollamaChatRequestSchema.parse(JSON.parse(options.body));
    expect(body).toMatchObject({
      model: 'qwen3.5:4b',
      think: false,
      stream: false,
      options: { temperature: 0.3 },
      format: { type: 'object', additionalProperties: false },
    });
    expect(body.messages[1]!.content).toBe(
      `<cadence_context>\n${JSON.stringify({ context })}\n</cadence_context>`,
    );
    expect(options?.signal).toBeInstanceOf(AbortSignal);
  });

  it.each([
    {
      name: 'recommendations',
      generate: () => provider.generateRecommendations(recommendationContext),
      output: recommendations,
    },
    {
      name: 'habit adjustment',
      generate: () =>
        provider.generateHabitAdjustment({
          title: 'Read 30 pages',
          frequency: { frequencyType: 'DAILY', frequencyConfig: {} },
          missedScheduledCount: 3,
          missRate: 43,
          stressLevel: 8,
          sleepHours: 6,
        }),
      output: {
        suggestedTitle: 'Read one page',
        frequency: {
          frequencyType: 'X_PER_WEEK',
          frequencyConfig: { target: 2 },
        },
        rationale: 'Lower the effort while restarting.',
      },
    },
    {
      name: 'habit adjustment with null profile metrics',
      generate: () =>
        provider.generateHabitAdjustment({
          title: 'Read 30 pages',
          frequency: { frequencyType: 'DAILY', frequencyConfig: {} },
          missedScheduledCount: 3,
          missRate: 43,
          stressLevel: null,
          sleepHours: null,
        }),
      output: {
        suggestedTitle: 'Read 15 pages',
        frequency: {
          frequencyType: 'WEEKDAYS',
          frequencyConfig: {},
        },
        rationale: 'Halving the target keeps momentum manageable.',
      },
    },
    {
      name: 'program insight',
      generate: () =>
        provider.generateProgramInsight({
          periodStart: '2026-12-14',
          periodEnd: '2026-12-20',
          activeMemberCount: 5,
          participationRate: 75,
          areaCompletionRates: context.areaCompletionRates,
          completionDelta: 3,
        }),
      output: { summaryMarkdown: '- Participation is 75% across the group.' },
    },
  ])(
    'validates a $name response against its own contract',
    async ({ generate, output }) => {
      fetchMock.mockResolvedValue(
        new Response(
          JSON.stringify({ message: { content: JSON.stringify(output) } }),
        ),
      );
      await expect(generate()).resolves.toEqual(output);
    },
  );

  it.each([
    'not JSON',
    JSON.stringify({ weakestLifeArea: 'unknown', summaryParagraph: 'bad' }),
    JSON.stringify({
      weakestLifeArea: 'social',
      summaryParagraph: 'x'.repeat(1201),
    }),
  ])('rejects malformed model output', async (content) => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ message: { content } })),
    );
    await expect(provider.generateWeeklyInsight(context)).rejects.toThrow();
  });

  it('rejects recommendation titles exceeding the shared contract limit', async () => {
    const output = structuredClone(recommendations);
    output.recommendations.career[0]!.title = 'x'.repeat(121);
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({ message: { content: JSON.stringify(output) } }),
      ),
    );
    await expect(
      provider.generateRecommendations(recommendationContext),
    ).rejects.toThrow();
  });

  it('reports upstream HTTP failure without copying its response body', async () => {
    fetchMock.mockResolvedValue(
      new Response('private upstream detail', { status: 404 }),
    );
    await expect(provider.generateWeeklyInsight(context)).rejects.toThrow(
      'Ollama returned HTTP 404',
    );
  });

  it('propagates timeouts for BullMQ to retry', async () => {
    const timeout = jest.spyOn(AbortSignal, 'timeout');
    const slowProvider = new OllamaAiCoachProvider(
      new ConfigService({
        OLLAMA_BASE_URL: 'http://localhost:11434',
        OLLAMA_MODEL: 'qwen3.5:4b',
        OLLAMA_TIMEOUT_MS: 10,
      }),
    );
    fetchMock.mockImplementation(
      (_url, options) =>
        new Promise((_resolve, reject) => {
          const signal = options!.signal!;
          signal.addEventListener(
            'abort',
            () => reject(new DOMException('Timed out', 'TimeoutError')),
            { once: true },
          );
        }),
    );
    try {
      await expect(
        slowProvider.generateWeeklyInsight(context),
      ).rejects.toMatchObject({ name: 'TimeoutError' });
      expect(timeout).toHaveBeenCalledWith(10);
    } finally {
      timeout.mockRestore();
    }
  });

  it('rejects invalid context before sending anything to Ollama', () => {
    expect(() =>
      provider.generateWeeklyInsight({ ...context, note: 'private' } as never),
    ).toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
