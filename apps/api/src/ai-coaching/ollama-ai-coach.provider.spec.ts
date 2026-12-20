import { ConfigService } from '@nestjs/config';
import { ollamaChatRequestSchema } from '@repo/contracts';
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
    areaCompletionRates: { career: 80, health: 75, social: 30, learning: 60 },
    weakestLifeArea: 'social' as const,
    activeStreaks: [],
  };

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
      summaryParagraph: 'Try one small social habit this week.',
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
    expect(JSON.parse(body.messages[1]!.content)).toEqual({ context });
    expect(options?.signal).toBeInstanceOf(AbortSignal);
  });

  it.each([
    'not JSON',
    JSON.stringify({ weakestLifeArea: 'unknown', summaryParagraph: 'bad' }),
  ])('rejects malformed model output', async (content) => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ message: { content } })),
    );
    await expect(provider.generateWeeklyInsight(context)).rejects.toThrow();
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
    fetchMock.mockRejectedValue(new DOMException('Timed out', 'TimeoutError'));
    await expect(provider.generateWeeklyInsight(context)).rejects.toThrow(
      'Timed out',
    );
  });

  it('rejects invalid context before sending anything to Ollama', () => {
    expect(() =>
      provider.generateWeeklyInsight({ ...context, note: 'private' } as never),
    ).toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
