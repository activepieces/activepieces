import {
  HttpError,
  HttpHeaders,
  HttpMethod,
  httpClient,
} from '@activepieces/pieces-common';
import { AppConnectionType } from '@activepieces/pieces-framework';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { lxmone } from '../src/index';
import { generateImageAction } from '../src/lib/actions/generate-image';
import { generateSpeechAction } from '../src/lib/actions/generate-speech';
import { generateVideoAction } from '../src/lib/actions/generate-video';
import { getPricingAction } from '../src/lib/actions/get-pricing';
import { getVideoTaskAction } from '../src/lib/actions/get-video-task';
import { lxmoneAuth } from '../src/lib/common/auth';
import { LxmoneApiError, lxmoneClient } from '../src/lib/common/client';
import {
  LIVE_IMAGE_MODELS,
  LIVE_SPEECH_MODELS,
  LIVE_VIDEO_MODELS,
} from '../src/lib/common/models';

const TEST_SECRET_AUTH = {
  type: AppConnectionType.SECRET_TEXT as const,
  secret_text: 'sk-test-lxmone-key',
};

function okResponse<T>(body: T, status = 200, headers: HttpHeaders = {}) {
  return { status, headers, body };
}

function makeActionContext<TProps extends Record<string, unknown>>(
  propsValue: TProps,
  overrides: {
    auth?: typeof TEST_SECRET_AUTH | undefined;
    filesWrite?: ReturnType<typeof vi.fn>;
  } = {}
) {
  const write =
    overrides.filesWrite ??
    vi.fn(async ({ fileName }: { fileName: string; data: Buffer }) => `file://${fileName}`);
  return {
    auth: 'auth' in overrides ? overrides.auth : TEST_SECRET_AUTH,
    propsValue,
    files: { write },
  };
}

describe('@activepieces/piece-lxmone metadata and models', () => {
  it('registers lowercase lxmone.xyz metadata and all 5 actions', () => {
    expect(lxmone.displayName).toBe('lxmone.xyz');
    expect(lxmone.logoUrl).toBe('https://lxmone.xyz/logo.svg');
    expect(Object.keys(lxmone.actions())).toEqual([
      'generate_video',
      'get_video_task',
      'generate_image',
      'generate_speech',
      'get_pricing',
    ]);
    expect(lxmone.triggers()).toEqual({});
  });

  it('lists only the expected live models across video, image, and speech', () => {
    expect(LIVE_VIDEO_MODELS.map((m) => m.value)).toEqual([
      'seedance-2.6-flash',
      'seedance-2.6-g',
      'seedance-2.6-flash-t',
      'seedance-2.6-t',
      'wan3.0-video',
      'wan3.0-fixed',
      'kling-4.5-preview',
      'pixverse-v7',
      'happywan',
      'minimax-h3-8s',
      'minimax-h3-15s',
      'minimax-h3-30s',
    ]);
    expect(LIVE_IMAGE_MODELS.map((m) => m.value)).toEqual([
      'seedream-5.5',
      'gpt-image-2.6',
      'nano-banana-3',
    ]);
    expect(LIVE_SPEECH_MODELS.map((m) => m.value)).toEqual([
      'seed-tts-3.0',
      'seed-audio-1.5',
    ]);
  });
});

describe('lxmoneAuth validation', () => {
  afterEach(() => vi.restoreAllMocks());

  it('validates API key via zero-billable GET https://lxmone.xyz/v1/models without redirects or retries', async () => {
    const spy = vi
      .spyOn(httpClient, 'sendRequest')
      .mockResolvedValue(okResponse({ object: 'list', data: [] }));

    const result = await lxmoneAuth.validate!({
      auth: '  sk-valid-key  ',
      server: {} as never,
    });

    expect(result).toEqual({ valid: true });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][0]).toMatchObject({
      method: HttpMethod.GET,
      url: 'https://lxmone.xyz/v1/models',
      headers: {
        Authorization: 'Bearer sk-valid-key',
        Accept: 'application/json',
      },
      followRedirects: false,
      retries: 0,
      redactBodyInErrors: true,
    });
  });

  it('rejects empty API keys without making a network request', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest');
    const result = await lxmoneClient.validateApiKey('   ');
    expect(result.valid).toBe(false);
    expect(spy).not.toHaveBeenCalled();
  });

  it('returns invalid on HTTP 401', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(
      new HttpError({}, { status: 401, responseBody: { error: { message: 'Invalid API key' } } })
    );
    const result = await lxmoneClient.validateApiKey('sk-bad');
    expect(result).toMatchObject({
      valid: false,
      error: expect.stringContaining('HTTP 401'),
    });
  });

  it('refuses 302 redirects to protect Bearer credentials', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockResolvedValue(
      okResponse('', 302, { location: 'https://evil.example/steal' })
    );
    const result = await lxmoneClient.validateApiKey('sk-secret');
    expect(result).toMatchObject({
      valid: false,
      error: expect.stringMatching(/redirect/i),
    });
  });
});

describe('generate_video action and polling safety', () => {
  afterEach(() => vi.restoreAllMocks());

  it('submits single-attempt billable POST /v1/videos with optional Idempotency-Key', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest').mockResolvedValue(
      okResponse({ id: 'vid_123', status: 'queued' })
    );

    const ctx = makeActionContext({
      model: 'seedance-2.6-flash',
      prompt: 'Cinematic sunrise over misty alpine ridge',
      duration: 8,
      aspectRatio: '16:9',
      resolution: '720p',
      imageUrls: ['https://example.com/frame.png'],
      idempotencyKey: 'idem-video-001',
      waitForCompletion: false,
    });

    const result = await generateVideoAction.run(ctx as never);

    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][0]).toMatchObject({
      method: HttpMethod.POST,
      url: 'https://lxmone.xyz/v1/videos',
      followRedirects: false,
      retries: 0,
      redactBodyInErrors: true,
      headers: {
        Authorization: 'Bearer sk-test-lxmone-key',
        'Content-Type': 'application/json',
        'Idempotency-Key': 'idem-video-001',
      },
      body: {
        model: 'seedance-2.6-flash',
        prompt: 'Cinematic sunrise over misty alpine ridge',
        duration: 8,
        aspect_ratio: '16:9',
        resolution: '720p',
        reference_images: ['https://example.com/frame.png'],
      },
    });
    expect(result).toMatchObject({
      taskId: 'vid_123',
      model: 'seedance-2.6-flash',
      status: 'queued',
      timedOut: false,
      pollAttempts: 0,
    });
  });

  it('maps duration to seconds for minimax-h3-* models and never retries billable POST on HTTP 500', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(
      new HttpError({}, { status: 500, responseBody: { message: 'Upstream timeout' } })
    );

    const ctx = makeActionContext({
      model: 'minimax-h3-15s',
      prompt: 'Ocean waves at dusk',
      duration: 15,
      waitForCompletion: false,
    });

    await expect(generateVideoAction.run(ctx as never)).rejects.toThrow(LxmoneApiError);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][0].body).toMatchObject({
      model: 'minimax-h3-15s',
      seconds: 15,
    });
    expect(spy.mock.calls[0][0].headers).not.toHaveProperty('Idempotency-Key');
  });

  it('applies bounded exponential backoff on HTTP 429 and 409 during polling only, then completes', async () => {
    let now = 0;
    const sleeps: number[] = [];
    const sleepFn = async (ms: number) => {
      sleeps.push(ms);
      now += ms;
    };

    const spy = vi
      .spyOn(httpClient, 'sendRequest')
      .mockRejectedValueOnce(new HttpError({}, { status: 429, responseBody: { message: 'Too many requests' } }))
      .mockRejectedValueOnce(new HttpError({}, { status: 409, responseBody: { message: 'State busy' } }))
      .mockResolvedValueOnce(okResponse({ id: 'vid_456', status: 'processing', progress: 50 }))
      .mockResolvedValueOnce(
        okResponse({
          id: 'vid_456',
          status: 'completed',
          metadata: { direct_url: 'https://cdn.lxmone.xyz/out/vid_456.mp4' },
        })
      );

    const result = await lxmoneClient.pollVideoTask({
      apiKey: 'sk-test-lxmone-key',
      taskId: 'vid_456',
      pollIntervalMs: 3_000,
      maxWaitMs: 60_000,
      baseBackoffMs: 1_000,
      maxBackoffMs: 8_000,
      maxTransientRetries: 4,
      sleepFn,
      nowFn: () => now,
    });

    expect(spy).toHaveBeenCalledTimes(4);
    expect(sleeps).toEqual([1_000, 2_000, 3_000]);
    expect(result).toMatchObject({
      taskId: 'vid_456',
      status: 'completed',
      videoUrl: 'https://cdn.lxmone.xyz/out/vid_456.mp4',
      timedOut: false,
      pollAttempts: 4,
    });
  });

  it('aborts polling after maxTransientRetries consecutive 429/409 responses', async () => {
    let now = 0;
    const sleeps: number[] = [];
    const sleepFn = async (ms: number) => {
      sleeps.push(ms);
      now += ms;
    };

    const spy = vi
      .spyOn(httpClient, 'sendRequest')
      .mockRejectedValue(new HttpError({}, { status: 429, responseBody: { message: 'Rate limited' } }));

    await expect(
      lxmoneClient.pollVideoTask({
        apiKey: 'sk-test-lxmone-key',
        taskId: 'vid_rate',
        maxWaitMs: 120_000,
        baseBackoffMs: 500,
        maxBackoffMs: 1_500,
        maxTransientRetries: 3,
        sleepFn,
        nowFn: () => now,
      })
    ).rejects.toThrow(/aborted after 3 consecutive HTTP 429/);

    expect(spy).toHaveBeenCalledTimes(4);
    expect(sleeps).toEqual([500, 1_000, 1_500]);
  });

  it('strictly halts on unverified and failed task states without further polling', async () => {
    for (const terminalStatus of ['unverified', 'failed'] as const) {
      vi.restoreAllMocks();
      const spy = vi.spyOn(httpClient, 'sendRequest').mockResolvedValueOnce(
        okResponse({
          id: 'vid_halt',
          status: terminalStatus,
          error: `Task entered ${terminalStatus}`,
        })
      );
      const sleepFn = vi.fn(async () => undefined);

      const err = await lxmoneClient
        .pollVideoTask({
          apiKey: 'sk-test-lxmone-key',
          taskId: 'vid_halt',
          sleepFn,
        })
        .catch((e: unknown) => e);

      expect(err).toBeInstanceOf(LxmoneApiError);
      expect((err as LxmoneApiError).taskStatus).toBe(terminalStatus);
      expect(spy).toHaveBeenCalledTimes(1);
      expect(sleepFn).not.toHaveBeenCalled();
    }
  });

  it('halts immediately on non-429/409 HTTP error during polling (no blind retry)', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(
      new HttpError({}, { status: 500, responseBody: { message: 'Server error' } })
    );
    const sleepFn = vi.fn(async () => undefined);

    await expect(
      lxmoneClient.pollVideoTask({
        apiKey: 'sk-test-lxmone-key',
        taskId: 'vid_500',
        sleepFn,
      })
    ).rejects.toThrow(LxmoneApiError);

    expect(spy).toHaveBeenCalledTimes(1);
    expect(sleepFn).not.toHaveBeenCalled();
  });

  it('returns timedOut: true while preserving taskId when wait window expires', async () => {
    let now = 0;
    const sleepFn = async (ms: number) => {
      now += ms;
    };
    vi.spyOn(httpClient, 'sendRequest').mockResolvedValue(
      okResponse({ id: 'vid_slow', status: 'processing', progress: 20 })
    );

    const result = await lxmoneClient.pollVideoTask({
      apiKey: 'sk-test-lxmone-key',
      taskId: 'vid_slow',
      pollIntervalMs: 2_000,
      maxWaitMs: 3_000,
      sleepFn,
      nowFn: () => now,
    });

    expect(result).toMatchObject({
      taskId: 'vid_slow',
      status: 'processing',
      timedOut: true,
    });
  });

  it('rejects non-HTTP reference image URLs before billing', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest');
    const ctx = makeActionContext({
      model: 'wan3.0-video',
      prompt: 'Test prompt',
      imageUrls: ['file:///etc/passwd'],
    });
    await expect(generateVideoAction.run(ctx as never)).rejects.toThrow(/http:\/\/ or https:\/\//);
    expect(spy).not.toHaveBeenCalled();
  });
});

describe('get_video_task action', () => {
  afterEach(() => vi.restoreAllMocks());

  it('retrieves task status and video URL from GET /v1/videos/{taskId}', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest').mockResolvedValue(
      okResponse({
        id: 'task_abc',
        status: 'succeeded',
        video_url: 'https://cdn.lxmone.xyz/videos/task_abc.mp4',
        progress: 100,
      })
    );

    const ctx = makeActionContext({ taskId: 'task_abc' });
    const result = await getVideoTaskAction.run(ctx as never);

    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][0]).toMatchObject({
      method: HttpMethod.GET,
      url: 'https://lxmone.xyz/v1/videos/task_abc',
      followRedirects: false,
      retries: 0,
    });
    expect(result).toMatchObject({
      taskId: 'task_abc',
      status: 'succeeded',
      videoUrl: 'https://cdn.lxmone.xyz/videos/task_abc.mp4',
      progress: 100,
    });
  });

  it('rejects invalid path characters in taskId', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest');
    const ctx = makeActionContext({ taskId: '../admin' });
    await expect(getVideoTaskAction.run(ctx as never)).rejects.toThrow(/invalid path characters/);
    expect(spy).not.toHaveBeenCalled();
  });
});

describe('generate_image action', () => {
  afterEach(() => vi.restoreAllMocks());

  it('submits single-attempt POST /v1/images/generations and returns image URLs', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest').mockResolvedValue(
      okResponse({
        created: 1735689600,
        data: [
          {
            url: 'https://cdn.lxmone.xyz/images/img_1.png',
            revised_prompt: 'Refined prompt',
          },
        ],
      })
    );

    const ctx = makeActionContext({
      model: 'seedream-5.5',
      prompt: 'Minimalist ceramic teapot on oak table',
      size: '1024x1024',
      n: 1,
      responseFormat: 'url',
      idempotencyKey: 'idem-img-01',
    });

    const result = await generateImageAction.run(ctx as never);

    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][0]).toMatchObject({
      method: HttpMethod.POST,
      url: 'https://lxmone.xyz/v1/images/generations',
      followRedirects: false,
      retries: 0,
      headers: {
        Authorization: 'Bearer sk-test-lxmone-key',
        'Content-Type': 'application/json',
        'Idempotency-Key': 'idem-img-01',
      },
      body: {
        model: 'seedream-5.5',
        prompt: 'Minimalist ceramic teapot on oak table',
        size: '1024x1024',
        n: 1,
        response_format: 'url',
      },
    });
    expect(result).toMatchObject({
      model: 'seedream-5.5',
      created: 1735689600,
      imageUrl: 'https://cdn.lxmone.xyz/images/img_1.png',
      images: [
        {
          url: 'https://cdn.lxmone.xyz/images/img_1.png',
          b64Json: null,
          revisedPrompt: 'Refined prompt',
        },
      ],
    });
  });

  it('does not retry billable image POST on failure', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(
      new HttpError({}, { status: 503, responseBody: { message: 'Busy' } })
    );
    const ctx = makeActionContext({
      model: 'nano-banana-3',
      prompt: 'Studio portrait',
    });
    await expect(generateImageAction.run(ctx as never)).rejects.toThrow(LxmoneApiError);
    expect(spy).toHaveBeenCalledTimes(1);
  });
});

describe('generate_speech action', () => {
  afterEach(() => vi.restoreAllMocks());

  it('submits single-attempt POST /v1/audio/speech and writes binary audio to files', async () => {
    const audioBytes = Buffer.from('FAKE_MP3_BINARY_DATA');
    const spy = vi.spyOn(httpClient, 'sendRequest').mockResolvedValue(
      okResponse(audioBytes, 200, { 'content-type': 'audio/mpeg' })
    );
    const filesWrite = vi.fn(async ({ fileName }: { fileName: string }) => `ap://files/${fileName}`);

    const ctx = makeActionContext(
      {
        model: 'seed-tts-3.0',
        input: 'Welcome to lxmone.xyz.',
        voice: 'narrator-en',
        responseFormat: 'mp3',
        speed: 1.0,
        idempotencyKey: 'idem-tts-01',
      },
      { filesWrite }
    );

    const result = await generateSpeechAction.run(ctx as never);

    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][0]).toMatchObject({
      method: HttpMethod.POST,
      url: 'https://lxmone.xyz/v1/audio/speech',
      followRedirects: false,
      retries: 0,
      responseType: 'arraybuffer',
      headers: {
        Authorization: 'Bearer sk-test-lxmone-key',
        'Content-Type': 'application/json',
        'Idempotency-Key': 'idem-tts-01',
      },
      body: {
        model: 'seed-tts-3.0',
        input: 'Welcome to lxmone.xyz.',
        voice: 'narrator-en',
        response_format: 'mp3',
        speed: 1.0,
      },
    });
    expect(filesWrite).toHaveBeenCalledWith({
      fileName: 'lxmone-speech.mp3',
      data: audioBytes,
    });
    expect(result).toEqual({
      model: 'seed-tts-3.0',
      contentType: 'audio/mpeg',
      fileName: 'lxmone-speech.mp3',
      audioFile: 'ap://files/lxmone-speech.mp3',
      sizeBytes: audioBytes.length,
    });
  });

  it('handles JSON responses from /v1/audio/speech cleanly', async () => {
    const jsonBytes = Buffer.from(
      JSON.stringify({ id: 'aud_1', status: 'queued' }),
      'utf8'
    );
    vi.spyOn(httpClient, 'sendRequest').mockResolvedValue(
      okResponse(jsonBytes, 200, { 'content-type': 'application/json' })
    );

    const ctx = makeActionContext({
      model: 'seed-audio-1.5',
      input: 'Short test line',
    });

    const result = await generateSpeechAction.run(ctx as never);
    expect(result).toEqual({
      model: 'seed-audio-1.5',
      contentType: 'application/json',
      audioFile: null,
      data: { id: 'aud_1', status: 'queued' },
    });
  });

  it('rejects out-of-range speed without making an HTTP call', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest');
    const ctx = makeActionContext({
      model: 'seed-tts-3.0',
      input: 'Hello',
      speed: 5.0,
    });
    await expect(generateSpeechAction.run(ctx as never)).rejects.toThrow(/0\.25 and 4\.0/);
    expect(spy).not.toHaveBeenCalled();
  });
});

describe('get_pricing action', () => {
  afterEach(() => vi.restoreAllMocks());

  it('fetches zero-auth model catalog with lang=en and filters available models', async () => {
    expect(getPricingAction.requireAuth).toBe(false);
    const spy = vi.spyOn(httpClient, 'sendRequest').mockResolvedValue(
      okResponse({
        code: 0,
        data: {
          generated_at: '2026-12-31T20:00:00+08:00',
          refresh_after_seconds: 15,
          models: [
            {
              name: 'seedance-2.6-flash',
              purpose: 'video',
              family: 'seedance',
              available: true,
              protocol_id: 'async-video-videos',
              description_en: 'Fast video model',
              pricing_usd: { currency: 'USD', summary: 'from $0.0398/sec' },
              capabilities: { max_seconds: 30 },
            },
            {
              name: 'legacy-unavailable-model',
              purpose: 'video',
              family: 'legacy',
              available: false,
              protocol_id: 'async-video-videos',
              description_en: 'Unavailable model',
              pricing_usd: { currency: 'USD', summary: 'from $0.10/sec' },
            },
            {
              name: 'seedream-5.5',
              purpose: 'image',
              family: 'seedream',
              available: true,
              protocol_id: 'openai-images',
              description_en: 'Image model',
              pricing_usd: { currency: 'USD', summary: '$0.0264 / image' },
            },
          ],
        },
      })
    );

    const ctx = makeActionContext(
      { purpose: 'video', onlyAvailable: true, modelFilter: 'seedance' },
      { auth: undefined }
    );
    const result = await getPricingAction.run(ctx as never);

    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][0]).toMatchObject({
      method: HttpMethod.GET,
      url: 'https://lxmone.xyz/api/v1/docs/model-catalog',
      queryParams: { lang: 'en' },
      followRedirects: false,
      retries: 0,
    });
    expect(spy.mock.calls[0][0].headers).not.toHaveProperty('Authorization');
    expect(result).toEqual({
      generatedAt: '2026-12-31T20:00:00+08:00',
      refreshAfterSeconds: 15,
      totalCount: 1,
      models: [
        {
          name: 'seedance-2.6-flash',
          purpose: 'video',
          family: 'seedance',
          available: true,
          protocolId: 'async-video-videos',
          description: 'Fast video model',
          pricingUsd: { currency: 'USD', summary: 'from $0.0398/sec' },
          capabilities: { max_seconds: 30 },
        },
      ],
    });
  });
});
