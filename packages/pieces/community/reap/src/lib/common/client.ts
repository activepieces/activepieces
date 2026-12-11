import { httpClient, HttpError, HttpMethod } from '@activepieces/pieces-common';

export const reapApi = {
  BASE_URL: 'https://public.reap.video/api/v1/automation',
  call,
  list,
  putFile,
  source,
  outcome,
  millis,
  project,
  clip,
  post,
  postText,
  row,
  isRecord,
  records,
  text,
  strings,
};

async function call({
  apiKey,
  method,
  path,
  query = {},
  body,
}: {
  apiKey: string;
  method: HttpMethod;
  path: string;
  query?: ReapQuery;
  body?: Record<string, unknown>;
}): Promise<Record<string, unknown>> {
  const search = new URLSearchParams(
    Object.entries(query).flatMap(([key, value]) => (value === undefined ? [] : [value].flat().map((item) => [key, item])))
  ).toString();
  try {
    const response = await httpClient.sendRequest({
      method,
      url: `${reapApi.BASE_URL}${path}${search.length > 0 ? `?${search}` : ''}`,
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body,
      timeout: REQUEST_TIMEOUT_MS,
    });
    return isRecord(response.body) ? response.body : {};
  } catch (error) {
    if (!(error instanceof HttpError)) {
      throw error;
    }
    const details = isRecord(error.response.body) ? error.response.body : {};
    throw new ReapApiError({
      message: describeFailure({ status: error.response.status, details }),
      status: error.response.status,
      code: text(details['code']),
    });
  }
}

async function list({
  apiKey,
  path,
  key,
  query = {},
  limit,
}: {
  apiKey: string;
  path: string;
  key: string;
  query?: ReapQuery;
  limit: number;
}): Promise<Record<string, unknown>[]> {
  const pageSize = String(Math.min(limit, MAX_PAGE_SIZE));
  const rows: Record<string, unknown>[] = [];
  for (let page = 1; rows.length < limit; page++) {
    const body = await call({ apiKey, method: HttpMethod.GET, path, query: { ...query, page: String(page), pageSize } });
    const found = records(body[key]);
    rows.push(...found);
    if (found.length === 0 || page >= Number(body['totalPages'] ?? 1)) {
      break;
    }
  }
  return rows.slice(0, limit);
}

async function putFile({ uploadUrl, data, contentType }: { uploadUrl: string; data: Buffer; contentType: string }): Promise<void> {
  try {
    await httpClient.sendRequest({
      method: HttpMethod.PUT,
      url: uploadUrl,
      headers: { 'Content-Type': contentType },
      body: data,
      timeout: UPLOAD_TIMEOUT_MS,
      redactBodyInErrors: true,
    });
  } catch (error) {
    if (!(error instanceof HttpError)) {
      throw error;
    }
    throw new ReapApiError({
      message: `Reap's storage refused the video (HTTP ${error.response.status}). The upload link may have expired; run the step again.`,
      status: error.response.status,
    });
  }
}

function source({ sourceUrl, uploadId, linkName }: { sourceUrl: unknown; uploadId: unknown; linkName: string }): { sourceUrl: string } | { uploadId: string } {
  const link = text(sourceUrl);
  const upload = text(uploadId);
  if (link !== undefined && upload === undefined) {
    return { sourceUrl: link };
  }
  if (upload !== undefined && link === undefined) {
    return { uploadId: upload };
  }
  throw new Error(`Reap needs exactly one video: fill in either ${linkName} or Upload ID, not both.`);
}

function outcome(status: unknown): { is_finished: boolean; is_successful: boolean } {
  const isSuccessful = status === 'completed';
  return { is_finished: isSuccessful || ENDED_STATUSES.includes(String(status)), is_successful: isSuccessful };
}

function project(value: unknown): Record<string, unknown> {
  const fields = row({ value, fields: PROJECT_FIELDS, nested: PROJECT_NESTED });
  return { ...fields, ...outcome(fields['status']) };
}

function clip(value: unknown): Record<string, unknown> {
  return row({ value, fields: CLIP_FIELDS, nested: CLIP_NESTED });
}

function post(value: unknown): Record<string, unknown> {
  return row({ value, fields: POST_FIELDS });
}

function postText({
  title,
  description,
  tags,
  platformSettings,
}: {
  title?: unknown;
  description?: unknown;
  tags?: unknown;
  platformSettings?: unknown;
}): { title?: string; description?: string; tags?: string[]; platformSettings?: Record<string, unknown> } {
  const tagList = strings(tags);
  return {
    title: text(title),
    description: text(description),
    tags: tagList.length > 0 ? tagList : undefined,
    platformSettings: isRecord(platformSettings) ? platformSettings : undefined,
  };
}

function row({
  value,
  fields,
  nested = {},
}: {
  value: unknown;
  fields: readonly string[];
  nested?: Record<string, readonly string[]>;
}): Record<string, unknown> {
  const item = isRecord(value) ? value : {};
  return Object.fromEntries([
    ...fields.map((field) => [snake(field), cell({ key: field, value: item[field] })]),
    ...Object.entries(nested).flatMap(([parent, children]) => {
      const group = item[parent];
      const inner = isRecord(group) ? group : {};
      return children.map((child) => [`${snake(parent)}_${snake(child)}`, cell({ key: child, value: inner[child] })]);
    }),
  ]);
}

function cell({ key, value }: { key: string; value: unknown }): unknown {
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value === 'number' && TIME_KEY.test(key)) {
    return new Date(millis(value)).toISOString();
  }
  if (Array.isArray(value)) {
    return value.every((item) => typeof item !== 'object' || item === null) ? value.join(', ') : JSON.stringify(value);
  }
  return isRecord(value) ? JSON.stringify(value) : value;
}

function millis(value: unknown): number {
  if (typeof value !== 'number') {
    return 0;
  }
  return value > MILLISECONDS_FROM ? value : value * 1000;
}

function snake(key: string): string {
  return key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
}

function describeFailure({ status, details }: { status: number; details: Record<string, unknown> }): string {
  const reason = text(details['message']) ?? text(details['detail']);
  if (details['code'] === 'API_NEEDS_PAID_PLAN') {
    return 'The Reap API needs a paid plan, and this workspace is on the free plan. Upgrade at reap.video/pricing, then try again.';
  }
  if (status === 401) {
    return `Reap did not accept the API key.${reason === undefined ? '' : ` ${reason}`} Create a key in Reap under Settings > API Keys.`;
  }
  const rateLimit = text(details['error']);
  if (status === 429 && rateLimit !== undefined) {
    return `Reap rate limit reached (${rateLimit}). Wait a minute and try again.`;
  }
  if (reason !== undefined) {
    return `Reap refused the request: ${reason}`;
  }
  if (status === 403) {
    return 'Reap did not allow this for this API key.';
  }
  if (status === 404) {
    return 'Reap could not find that. Check the project, clip or upload ID.';
  }
  if (status === 429) {
    return 'Reap is busy with too many requests or projects. Wait a minute and try again.';
  }
  return `Reap answered with HTTP ${status}.`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function records(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

function text(value: unknown): string | undefined {
  if (typeof value !== 'string' && typeof value !== 'number') {
    return undefined;
  }
  const trimmed = String(value).trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function strings(value: unknown): string[] {
  return (Array.isArray(value) ? value : [value]).flatMap((item) => text(item) ?? []);
}

const REQUEST_TIMEOUT_MS = 30000;
const UPLOAD_TIMEOUT_MS = 600000;
const MAX_PAGE_SIZE = 100;
const MILLISECONDS_FROM = 1e12;
const TIME_KEY = /(At|Date|On)$/;
const ENDED_STATUSES = ['invalid', 'expired', 'failed', 'error', 'cancelled'];
const VIDEO_FIELDS = ['duration', 'width', 'height', 'fps', 'size'];
const PROJECT_FIELDS = [
  'id',
  'title',
  'status',
  'projectType',
  'source',
  'thumbnail',
  'billedDuration',
  'genre',
  'topics',
  'clipDurations',
  'selectedStart',
  'selectedEnd',
  'exportResolution',
  'exportOrientation',
  'captionsPreset',
  'enableCaptions',
  'enableEmojis',
  'enableHighlights',
  'language',
  'dubbingLanguage',
  'translateTranscription',
  'translationLanguages',
  'transcriptionScript',
  'createdAt',
  'updatedAt',
];
const PROJECT_NESTED = {
  metadata: VIDEO_FIELDS,
  urls: ['videoFile', 'audioFile', 'transcription', 'transcription_srt', 'transcription_vtt', 'transcription_csv', 'transcription_txt'],
};
const CLIP_FIELDS = [
  'id',
  'projectId',
  'status',
  'title',
  'hook',
  'caption',
  'topic',
  'clipUrl',
  'duration',
  'startTime',
  'endTime',
  'segments',
  'viralityScore',
  'exportCount',
  'language',
  'translateTranscription',
  'translationLanguages',
  'transcriptionScript',
  'exportResolution',
  'exportOrientation',
  'captionsPreset',
  'enableCaptions',
  'enableEmojis',
  'enableHighlights',
  'createdAt',
  'updatedAt',
];
const CLIP_NESTED = { metadata: VIDEO_FIELDS };
const POST_FIELDS = [
  'id',
  'projectId',
  'clipId',
  'status',
  'title',
  'description',
  'tags',
  'platforms',
  'successPlatforms',
  'failedPlatforms',
  'integrations',
  'scheduleType',
  'scheduleDate',
  'publishDate',
  'urls',
  'platformSettings',
  'createdAt',
  'updatedAt',
];

export class ReapApiError extends Error {
  readonly status: number;
  readonly code: string | undefined;

  constructor({ message, status, code }: { message: string; status: number; code?: string }) {
    super(message);
    this.name = 'ReapApiError';
    this.status = status;
    this.code = code;
  }
}

type ReapQuery = Record<string, string | string[] | undefined>;
