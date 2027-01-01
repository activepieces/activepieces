import { HttpHeaders, HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { lxmoneAuth } from '../common/auth';
import { lxmoneClient, resolveApiKey } from '../common/client';
import { LIVE_SPEECH_MODELS, SPEECH_RESPONSE_FORMATS } from '../common/models';

function readHeader(headers: HttpHeaders, name: string): string | null {
  const target = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() !== target || value === undefined) {
      continue;
    }
    return Array.isArray(value) ? value[0] ?? null : value;
  }
  return null;
}

function resolveExtension(
  requestedFormat: string | undefined,
  contentType: string
): string {
  const lowerCt = contentType.toLowerCase();
  if (lowerCt.includes('wav')) return 'wav';
  if (lowerCt.includes('opus')) return 'opus';
  if (lowerCt.includes('flac')) return 'flac';
  if (lowerCt.includes('aac')) return 'aac';
  if (lowerCt.includes('pcm') || lowerCt.includes('l16')) return 'pcm';
  if (lowerCt.includes('mpeg') || lowerCt.includes('mp3')) return 'mp3';
  return requestedFormat || 'mp3';
}

export const generateSpeechAction = createAction({
  auth: lxmoneAuth,
  name: 'generate_speech',
  displayName: 'Generate Speech',
  description:
    'Synthesize speech from text with a single-attempt billable request on lxmone.xyz.',
  audience: 'both',
  errorHandlingOptions: {
    retryOnFailure: { defaultValue: false },
    continueOnFailure: { defaultValue: false },
  },
  aiMetadata: {
    description:
      'Submits a single-attempt billable POST /v1/audio/speech request to lxmone.xyz using a live speech model (seed-tts-3.0 or seed-audio-1.5). Never blindly retries failed billable requests.',
    idempotent: false,
  },
  props: {
    model: Property.StaticDropdown({
      displayName: 'Model',
      description: 'Live speech synthesis model on lxmone.xyz.',
      required: true,
      defaultValue: 'seed-tts-3.0',
      options: {
        options: LIVE_SPEECH_MODELS.map((m) => ({
          label: m.label,
          value: m.value,
        })),
      },
    }),
    input: Property.LongText({
      displayName: 'Text',
      description: 'The text to synthesize into speech.',
      required: true,
    }),
    voice: Property.ShortText({
      displayName: 'Voice',
      description: 'Optional voice identifier supported by the chosen model.',
      required: false,
    }),
    responseFormat: Property.StaticDropdown({
      displayName: 'Audio Format',
      description: 'Optional output audio format.',
      required: false,
      defaultValue: 'mp3',
      options: {
        options: SPEECH_RESPONSE_FORMATS.map((f) => ({
          label: f.label,
          value: f.value,
        })),
      },
    }),
    speed: Property.Number({
      displayName: 'Speed',
      description: 'Optional playback speed multiplier between 0.25 and 4.0.',
      required: false,
    }),
    idempotencyKey: Property.ShortText({
      displayName: 'Idempotency Key',
      description:
        'Optional unique key sent via the Idempotency-Key header to help prevent duplicate billing.',
      required: false,
      advanced: true,
    }),
  },
  async run({ auth, propsValue, files }) {
    const inputText = propsValue.input.trim();
    if (inputText.length === 0) {
      throw new Error('Text input must not be empty.');
    }

    if (propsValue.speed !== undefined) {
      if (
        !Number.isFinite(propsValue.speed) ||
        propsValue.speed < 0.25 ||
        propsValue.speed > 4.0
      ) {
        throw new Error('Speed must be between 0.25 and 4.0.');
      }
    }

    const payload: Record<string, unknown> = {
      model: propsValue.model,
      input: inputText,
    };

    const voice = propsValue.voice?.trim();
    if (voice) {
      payload['voice'] = voice;
    }

    if (propsValue.responseFormat) {
      payload['response_format'] = propsValue.responseFormat;
    }

    if (propsValue.speed !== undefined) {
      payload['speed'] = propsValue.speed;
    }

    const apiKey = resolveApiKey(auth);
    const response = await lxmoneClient.request<Buffer | ArrayBuffer | unknown>({
      apiKey,
      method: HttpMethod.POST,
      path: '/v1/audio/speech',
      body: payload,
      idempotencyKey: propsValue.idempotencyKey,
      responseType: 'arraybuffer',
      timeoutMs: 120_000,
    });

    const contentType =
      readHeader(response.headers, 'content-type') ?? 'audio/mpeg';
    const rawBuffer = Buffer.isBuffer(response.body)
      ? response.body
      : response.body instanceof ArrayBuffer
        ? Buffer.from(response.body)
        : null;

    if (contentType.toLowerCase().includes('application/json')) {
      const jsonText = rawBuffer
        ? rawBuffer.toString('utf8')
        : typeof response.body === 'string'
          ? response.body
          : JSON.stringify(response.body);
      const parsed: unknown = JSON.parse(jsonText);
      return {
        model: propsValue.model,
        contentType,
        audioFile: null,
        data: parsed,
      };
    }

    if (!rawBuffer || rawBuffer.length === 0) {
      throw new Error('lxmone.xyz speech synthesis returned an empty audio response.');
    }

    const ext = resolveExtension(propsValue.responseFormat, contentType);
    const fileName = `lxmone-speech.${ext}`;
    const audioFile = await files.write({
      fileName,
      data: rawBuffer,
    });

    return {
      model: propsValue.model,
      contentType,
      fileName,
      audioFile,
      sizeBytes: rawBuffer.length,
    };
  },
});
