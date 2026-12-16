import { HttpError, HttpMethod, httpClient } from '@activepieces/pieces-common';
import { ActionDef } from './definitions';

export const SKAVIO_BASE_URL = 'https://getskavio.com';
// Lets Skavio attribute API usage to this channel.
const USER_AGENT = 'skavio-activepieces/0.1.0';
const MAX_RETRIES = 4;

export type SkavioFile = { filename: string; data: Buffer };
type JobFile = { name: string; download_path: string; size_bytes?: number };
export type SkavioJob = {
  id: string;
  status: string;
  charged_credits?: number;
  error?: { message?: string } | string | null;
  result?: { files?: JobFile[] } | null;
};
export type DownloadedFile = { name: string; data: Buffer };
export type SkavioResult = {
  job_id: string;
  status: string;
  charged_credits?: number;
  estimated_credits?: number;
  message?: string;
  text?: string;
  invoice?: Record<string, unknown>;
  data?: unknown;
  downloads: DownloadedFile[];
};
export type RunOptions = { waitMs: number; pollMs: number; sleep: (ms: number) => Promise<void> };

export class SkavioError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
/** Polling defaults for actions (tests shorten them). Steps wait up to 5 min, then return the job ID. */
export const pollingDefaults: RunOptions = { waitMs: 300000, pollMs: 3000, sleep };

function describe(status: number, body: unknown): string {
  const b = body as { detail?: { message?: string } | string; error?: { message?: string } | string; message?: string } | undefined;
  const detail = typeof b?.detail === 'object' ? b.detail?.message : b?.detail;
  const error = typeof b?.error === 'object' ? b.error?.message : b?.error;
  const msg = detail ?? error ?? b?.message ?? (typeof body === 'string' ? body.slice(0, 300) : JSON.stringify(body));
  const hint = status === 401 ? ' (check the Skavio API key)' : status === 402 ? ' (not enough Skavio credits, top up at https://getskavio.com/pricing/)' : '';
  return `${msg}${hint}`;
}

/** Skavio API call with the key. 429/503 are retried with back-off (jobs carry an Idempotency-Key). */
async function api<T>(apiKey: string, method: HttpMethod, path: string, body?: unknown, extraHeaders: Record<string, string> = {}, opts?: RunOptions): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await httpClient.sendRequest<T>({
        method,
        url: `${SKAVIO_BASE_URL}${path}`,
        headers: { Authorization: `Bearer ${apiKey}`, 'User-Agent': USER_AGENT, ...extraHeaders },
        body,
      });
      return res.body;
    } catch (e) {
      if (!(e instanceof HttpError)) throw e;
      const { status, body: errBody } = e.response;
      if ((status === 429 || status === 503) && attempt < MAX_RETRIES) {
        await (opts?.sleep ?? sleep)(Math.min(30000, 5000 * 2 ** attempt));
        continue;
      }
      throw new SkavioError(`Skavio API ${method} ${path} failed (${status}): ${describe(status, errBody)}`, status);
    }
  }
}

export async function testAuth(apiKey: string): Promise<{ company_id?: number }> {
  return api(apiKey, HttpMethod.GET, '/v1/wallet');
}

/** Result files answer 307 to a signed storage URL, fetched WITHOUT the API key. */
async function download(apiKey: string, path: string): Promise<Buffer> {
  const first = await httpClient.sendRequest<ArrayBuffer>({
    method: HttpMethod.GET,
    url: `${SKAVIO_BASE_URL}${path}`,
    headers: { Authorization: `Bearer ${apiKey}`, 'User-Agent': USER_AGENT },
    followRedirects: false,
    responseType: 'arraybuffer',
  });
  if (first.status < 300) return Buffer.from(first.body);
  const location = first.headers?.['location'];
  if (typeof location !== 'string' || location === '') throw new SkavioError(`Skavio download of ${path} returned ${first.status} without a location`, first.status);
  const signed = await httpClient.sendRequest<ArrayBuffer>({
    method: HttpMethod.GET,
    url: new URL(location, SKAVIO_BASE_URL).toString(),
    responseType: 'arraybuffer',
  });
  return Buffer.from(signed.body);
}

export function resolveOperation(def: ActionDef, input: Record<string, unknown>): string {
  if (typeof def.operation === 'string') return def.operation;
  const choice = String(input[def.operation.input] ?? def.operation.default);
  const op = def.operation.map[choice];
  if (!op) throw new SkavioError(`Unsupported ${def.operation.input} "${choice}". Use one of: ${Object.keys(def.operation.map).join(', ')}`, 400);
  return op;
}

function buildOptions(def: ActionDef, input: Record<string, unknown>): Record<string, unknown> {
  const options: Record<string, unknown> = {};
  for (const opt of def.options ?? []) {
    const value = input[opt.key] ?? opt.default;
    if (value === undefined || value === null || value === '') continue;
    if (!opt.choices.includes(String(value))) throw new SkavioError(`${opt.label} must be one of: ${opt.choices.join(', ')}`, 400);
    options[opt.key] = value;
  }
  return options;
}

export async function collectResult(def: ActionDef | undefined, apiKey: string, job: SkavioJob): Promise<SkavioResult> {
  const downloads: DownloadedFile[] = [];
  for (const f of job.result?.files ?? []) downloads.push({ name: f.name, data: await download(apiKey, f.download_path) });
  const out: SkavioResult = { job_id: job.id, status: job.status, charged_credits: job.charged_credits, downloads };
  if (def?.json_result) {
    const json = downloads.find((f) => f.name === def.json_result);
    if (json) {
      try {
        out.data = JSON.parse(json.data.toString('utf8'));
      } catch {
        out.data = null;
      }
      const doc = (out.data as { documents?: { data?: Record<string, unknown> }[] } | null)?.documents?.[0]?.data;
      if (doc) {
        const { evidence: _evidence, ...fields } = doc;
        out.invoice = fields; // flat fields for mapping in later steps
      }
    }
  }
  const text = downloads.find((f) => /\.(txt|srt)$/i.test(f.name));
  if (text && (def === undefined || /text/.test(def.output))) out.text = text.data.toString('utf8');
  return out;
}

/** upload -> estimate -> job (max_credits = estimate, Idempotency-Key) -> poll -> download -> optional cleanup */
export async function runSkavioJob(
  def: ActionDef,
  apiKey: string,
  files: SkavioFile[],
  input: Record<string, unknown>,
  opts: RunOptions = pollingDefaults,
): Promise<SkavioResult> {
  const [minFiles, maxFiles] = def.files;
  if (files.length < minFiles || files.length > maxFiles) {
    throw new SkavioError(`${def.title} needs ${minFiles === maxFiles ? minFiles : `${minFiles}–${maxFiles}`} file(s), got ${files.length}.`, 400);
  }
  const operation = resolveOperation(def, input);
  const options = buildOptions(def, input);

  const form = new FormData();
  for (const f of files) form.append('files', new Blob([new Uint8Array(f.data)]), f.filename);
  const up = await api<{ uploads: { id: string }[] }>(apiKey, HttpMethod.POST, '/v1/uploads', form, {}, opts);
  const uploadIds = up.uploads.map((u) => u.id);

  const spec = { operation, upload_ids: uploadIds, options, ...(def.fields ? { fields: def.fields } : {}) };
  const est = await api<{ estimated_credits?: number }>(apiKey, HttpMethod.POST, '/v1/estimate', spec, {}, opts);
  const credits = Math.max(1, est.estimated_credits ?? 1);
  // Unique per call (fresh uploads), stable when the job request is retried. A per-run key would make every
  // loop iteration of a flow return the first iteration's job.
  const idempotencyKey = `ap-${def.key}-${uploadIds.join('-')}`.slice(0, 120);
  let job = await api<SkavioJob>(apiKey, HttpMethod.POST, '/v1/jobs', { ...spec, max_credits: credits }, { 'Idempotency-Key': idempotencyKey }, opts);

  const deadline = Date.now() + opts.waitMs;
  let wait = opts.pollMs;
  while (!['completed', 'failed', 'cancelled'].includes(job.status)) {
    if (Date.now() > deadline) {
      return { job_id: job.id, status: job.status, estimated_credits: credits, downloads: [],
        message: 'Still processing. Use "Get Job Result" with this job ID in a later step.' };
    }
    await opts.sleep(wait);
    wait = Math.min(Math.round(wait * 1.5), 15000);
    job = await api<SkavioJob>(apiKey, HttpMethod.GET, `/v1/jobs/${job.id}`, undefined, {}, opts);
  }
  if (job.status !== 'completed') {
    const reason = typeof job.error === 'string' ? job.error : job.error?.message ?? 'unknown error';
    throw new SkavioError(`Skavio job ${job.id} ${job.status}: ${reason}`, 422);
  }
  const out = await collectResult(def, apiKey, job);
  out.estimated_credits = credits;
  if (input['deleteAfter']) {
    await api(apiKey, HttpMethod.DELETE, `/v1/jobs/${job.id}`).catch(() => undefined);
    for (const id of uploadIds) await api(apiKey, HttpMethod.DELETE, `/v1/uploads/${id}`).catch(() => undefined);
  }
  return out;
}

export async function getSkavioJob(apiKey: string, jobId: string): Promise<SkavioResult> {
  const job = await api<SkavioJob>(apiKey, HttpMethod.GET, `/v1/jobs/${encodeURIComponent(jobId)}`);
  if (job.status !== 'completed') {
    const error = typeof job.error === 'string' ? job.error : job.error?.message;
    return { job_id: job.id, status: job.status, downloads: [], ...(error ? { message: error } : {}) };
  }
  return collectResult(undefined, apiKey, job);
}
