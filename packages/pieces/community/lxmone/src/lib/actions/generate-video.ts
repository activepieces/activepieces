import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { lxmoneAuth } from '../common/auth';
import {
  LxmoneApiError,
  extractTaskId,
  lxmoneClient,
  normalizeVideoTask,
  resolveApiKey,
} from '../common/client';
import {
  LIVE_VIDEO_MODELS,
  VIDEO_ASPECT_RATIOS,
  VIDEO_RESOLUTIONS,
} from '../common/models';

const TERMINAL_SUCCESS_STATUSES = new Set([
  'completed',
  'succeeded',
  'success',
  'done',
]);

const TERMINAL_HALT_STATUSES = new Set([
  'unverified',
  'failed',
  'error',
  'cancelled',
  'canceled',
]);

function validateHttpsUrls(values: unknown): string[] {
  if (!Array.isArray(values)) {
    return [];
  }
  const urls: string[] = [];
  for (const item of values) {
    if (typeof item !== 'string') {
      continue;
    }
    const trimmed = item.trim();
    if (trimmed.length === 0) {
      continue;
    }
    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      throw new Error(`Invalid reference image URL: ${trimmed}`);
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new Error(
        `Reference image URL must use http:// or https://: ${trimmed}`
      );
    }
    urls.push(trimmed);
  }
  return urls;
}

export const generateVideoAction = createAction({
  auth: lxmoneAuth,
  name: 'generate_video',
  displayName: 'Generate Video',
  description:
    'Start a single-attempt AI video generation task on lxmone.xyz, with optional bounded status polling.',
  audience: 'both',
  errorHandlingOptions: {
    retryOnFailure: { defaultValue: false },
    continueOnFailure: { defaultValue: false },
  },
  aiMetadata: {
    description:
      'Submits a single-attempt billable POST /v1/videos request to lxmone.xyz using a live video model. Never blindly retries billable submission; optionally supports Idempotency-Key and bounded polling with 429/409 backoff that halts immediately on failed or unverified states.',
    idempotent: false,
  },
  props: {
    model: Property.StaticDropdown({
      displayName: 'Model',
      description: 'Live video generation model on lxmone.xyz.',
      required: true,
      defaultValue: 'seedance-2.6-flash',
      options: {
        options: LIVE_VIDEO_MODELS.map((m) => ({
          label: m.label,
          value: m.value,
        })),
      },
    }),
    prompt: Property.LongText({
      displayName: 'Prompt',
      description: 'Text description of the video scene, motion, and style.',
      required: true,
    }),
    duration: Property.Number({
      displayName: 'Duration (seconds)',
      description:
        'Optional integer output duration in seconds (model-dependent; omit to use model default).',
      required: false,
    }),
    aspectRatio: Property.StaticDropdown({
      displayName: 'Aspect Ratio',
      description: 'Optional output aspect ratio.',
      required: false,
      options: {
        options: VIDEO_ASPECT_RATIOS.map((r) => ({
          label: r.label,
          value: r.value,
        })),
      },
    }),
    resolution: Property.StaticDropdown({
      displayName: 'Resolution',
      description: 'Optional output video resolution.',
      required: false,
      options: {
        options: VIDEO_RESOLUTIONS.map((r) => ({
          label: r.label,
          value: r.value,
        })),
      },
    }),
    imageUrls: Property.Array({
      displayName: 'Reference Image URLs',
      description:
        'Optional public HTTP(S) reference image URLs for image-to-video or frame guidance.',
      required: false,
    }),
    waitForCompletion: Property.Checkbox({
      displayName: 'Wait for Completion',
      description:
        'Poll GET /v1/videos/{taskId} until the video completes, halts, or times out. Polling backs off on HTTP 429/409 only and never re-submits the billable POST.',
      required: false,
      defaultValue: false,
    }),
    idempotencyKey: Property.ShortText({
      displayName: 'Idempotency Key',
      description:
        'Optional unique key sent via the Idempotency-Key header to help prevent duplicate billing.',
      required: false,
      advanced: true,
    }),
    pollIntervalSeconds: Property.Number({
      displayName: 'Poll Interval (seconds)',
      description: 'Seconds between status checks when Wait for Completion is enabled (1-60).',
      required: false,
      defaultValue: 5,
      advanced: true,
    }),
    maxWaitSeconds: Property.Number({
      displayName: 'Max Wait Time (seconds)',
      description:
        'Maximum seconds to wait before returning the in-progress task ID (10-600).',
      required: false,
      defaultValue: 180,
      advanced: true,
    }),
  },
  async run({ auth, propsValue }) {
    const prompt = propsValue.prompt.trim();
    if (prompt.length === 0) {
      throw new Error('Prompt must not be empty.');
    }

    const model = propsValue.model;
    const payload: Record<string, unknown> = {
      model,
      prompt,
    };

    if (propsValue.duration !== undefined) {
      if (!Number.isInteger(propsValue.duration) || propsValue.duration <= 0) {
        throw new Error('Duration must be a positive integer number of seconds.');
      }
      if (model.toLowerCase().startsWith('minimax-h3-')) {
        payload['seconds'] = propsValue.duration;
      } else {
        payload['duration'] = propsValue.duration;
      }
    }

    if (propsValue.aspectRatio) {
      payload['aspect_ratio'] = propsValue.aspectRatio;
    }

    if (propsValue.resolution) {
      payload['resolution'] = propsValue.resolution;
    }

    const referenceImages = validateHttpsUrls(propsValue.imageUrls);
    if (referenceImages.length > 0) {
      payload['reference_images'] = referenceImages;
    }

    const apiKey = resolveApiKey(auth);
    const created = await lxmoneClient.request<unknown>({
      apiKey,
      method: HttpMethod.POST,
      path: '/v1/videos',
      body: payload,
      idempotencyKey: propsValue.idempotencyKey,
    });

    const taskId = extractTaskId(created.body);
    const initial = normalizeVideoTask(created.body, taskId ?? '');
    const initialStatus = initial.status.toLowerCase();

    if (TERMINAL_HALT_STATUSES.has(initialStatus)) {
      const reason = initial.error ? `: ${initial.error}` : '';
      throw new LxmoneApiError({
        message: `lxmone.xyz video task ${initial.taskId || '(unknown)'} halted immediately with status "${initial.status}"${reason}.`,
        status: 422,
        responseBody: created.body,
        taskStatus: initialStatus,
      });
    }

    if (!propsValue.waitForCompletion || TERMINAL_SUCCESS_STATUSES.has(initialStatus)) {
      return {
        ...initial,
        model,
        timedOut: false,
        pollAttempts: 0,
      };
    }

    if (!taskId) {
      throw new LxmoneApiError({
        message:
          'lxmone.xyz video submission did not return a task ID to poll.',
        status: created.status,
        responseBody: created.body,
      });
    }

    const pollIntervalMs = (propsValue.pollIntervalSeconds ?? 5) * 1000;
    const maxWaitMs = (propsValue.maxWaitSeconds ?? 180) * 1000;

    const polled = await lxmoneClient.pollVideoTask({
      apiKey,
      taskId,
      pollIntervalMs,
      maxWaitMs,
    });

    return {
      ...polled,
      model,
    };
  },
});
