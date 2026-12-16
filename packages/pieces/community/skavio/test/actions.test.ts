import { HttpError, HttpMethod } from '@activepieces/pieces-common';
import { ApFile, AppConnectionType, createMockActionContext } from '@activepieces/pieces-framework';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { skavio } from '../src/index';
import { pollingDefaults, runSkavioJob } from '../src/lib/common/client';
import { DEFS } from '../src/lib/common/definitions';

const sendRequest = vi.fn();
vi.mock('@activepieces/pieces-common', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@activepieces/pieces-common')>();
  return { ...actual, httpClient: { sendRequest: (...args: unknown[]) => sendRequest(...args) } };
});

const BASE = 'https://getskavio.com';
const KEY = 'test-key';
const AUTH = { type: AppConnectionType.SECRET_TEXT, secret_text: KEY };

type Req = { method: HttpMethod; url: string; headers?: Record<string, string>; body?: unknown; followRedirects?: boolean };
type Job = { id: string; op: string; uploads: string[]; polls: number; need: number; fail?: boolean };

/** In-memory Skavio API: uploads, estimate, jobs, 307 downloads to a signed host, delete. */
function fakeSkavio() {
  const state = { requests: [] as Req[], uploads: {} as Record<string, string>, jobs: {} as Record<string, Job>, created: [] as { spec: Record<string, unknown>; idem?: string }[], n: 0 };
  const files = (op: string) => ({ 'flow-extract': ['data.json', 'data.xlsx'], 'ocr-txt': ['text.txt'], transcribe: ['transcript.srt'], meeting: ['meeting-report.txt', 'meeting-report.docx', 'meeting-report.pdf'] } as Record<string, string[]>)[op] ?? ['result.bin'];
  const content = (name: string) => name === 'data.json'
    ? JSON.stringify({ documents: [{ data: { supplier: 'Synthetic s.r.o.', total: 121, evidence: { p: 1 } } }] })
    : `CONTENT ${name}`;
  const fail = (status: number, body: unknown) => { throw new HttpError({}, { status, responseBody: body }); };
  sendRequest.mockImplementation(async (req: Req) => {
    state.requests.push(req);
    const url = new URL(req.url);
    if (url.host === 'storage.example') {
      const [, , jobId, idx] = url.pathname.split('/');
      return { status: 200, headers: {}, body: new TextEncoder().encode(content(files(state.jobs[jobId].op)[Number(idx)])).buffer };
    }
    if (req.headers?.['Authorization'] !== `Bearer ${KEY}`) fail(401, { detail: 'Invalid API key' });
    const path = url.pathname;
    if (path === '/v1/wallet') return { status: 200, headers: {}, body: { company_id: 5, balance: 1000 } };
    if (path === '/v1/uploads') {
      const ids = [...(req.body as FormData).getAll('files')].map((f) => { const id = `up_${++state.n}`; state.uploads[id] = (f as File).name; return id; });
      return { status: 200, headers: {}, body: { uploads: ids.map((id) => ({ id })) } };
    }
    if (path === '/v1/estimate' || (path === '/v1/jobs' && req.method === HttpMethod.POST)) {
      const spec = req.body as { operation: string; upload_ids: string[]; max_credits?: number };
      const credits = 3 * spec.upload_ids.length;
      if (path === '/v1/estimate') return { status: 200, headers: {}, body: { estimated_credits: credits } };
      if (state.uploads[spec.upload_ids[0]].includes('nocredit')) fail(402, { detail: 'Not enough credits.' });
      const id = `job_${++state.n}`;
      const name = state.uploads[spec.upload_ids[0]];
      state.jobs[id] = { id, op: spec.operation, uploads: spec.upload_ids, polls: 0, need: name.includes('slow') ? 100 : 1, fail: name.includes('failjob') };
      state.created.push({ spec, idem: req.headers?.['Idempotency-Key'] });
      return { status: 200, headers: {}, body: { id, status: 'queued' } };
    }
    const m = /^\/v1\/jobs\/([^/]+)(?:\/results\/(\d+))?$/.exec(path);
    const job = m ? state.jobs[m[1]] : undefined;
    if (m && !job) fail(404, { detail: 'job not found' });
    if (job && m?.[2] !== undefined) {
      expect(req.followRedirects).toBe(false);
      return { status: 307, headers: { location: `https://storage.example/signed/${job.id}/${m[2]}?sig=x` }, body: new ArrayBuffer(0) };
    }
    if (job && req.method === HttpMethod.DELETE) return { status: 200, headers: {}, body: { deleted: true } };
    if (job) {
      job.polls++;
      if (job.fail) return { status: 200, headers: {}, body: { id: job.id, status: 'failed', error: { message: 'Synthetic failure' } } };
      const done = job.polls >= job.need;
      return { status: 200, headers: {}, body: { id: job.id, status: done ? 'completed' : 'processing', charged_credits: done ? 3 : 0,
        result: done ? { files: files(job.op).map((name, i) => ({ name, download_path: `/v1/jobs/${job.id}/results/${i}` })) } : null } };
    }
    if (url.pathname.startsWith('/v1/uploads/') && req.method === HttpMethod.DELETE) return { status: 200, headers: {}, body: {} };
    return fail(404, { detail: 'not found' });
  });
  return state;
}

const file = (name: string) => new ApFile(name, Buffer.from(`SYNTHETIC ${name}`), name.split('.').pop());
const actions = skavio.actions();
async function run(name: string, propsValue: Record<string, unknown>) {
  const written: string[] = [];
  const ctx = { ...createMockActionContext({ propsValue: { deleteAfter: true, ...propsValue } }), auth: AUTH,
    files: { write: async ({ fileName }: { fileName: string }) => { written.push(fileName); return `https://files.example/${fileName}`; }, upload: async () => ({ id: 'x', url: 'x' }) } };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const out = (await actions[name].run(ctx as any)) as Record<string, any>;
  return { out, written };
}

describe('skavio piece', () => {
  let api: ReturnType<typeof fakeSkavio>;
  beforeEach(() => {
    sendRequest.mockReset();
    api = fakeSkavio();
    pollingDefaults.pollMs = 1; // no real 3 s waits between status checks
  });
  afterEach(() => { pollingDefaults.pollMs = 3000; });

  it('registers 10 actions + Get Job Result + custom API call', () => {
    expect(Object.keys(actions).sort()).toEqual([...Object.keys(DEFS), 'get_job_result', 'custom_api_call'].sort());
  });

  it('validates the API key against /v1/wallet', async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const auth = skavio.auth as any;
    await expect(auth.validate({ auth: KEY })).resolves.toEqual({ valid: true });
    const bad = await auth.validate({ auth: 'wrong' });
    expect(bad.valid).toBe(false);
    expect(bad.error).toContain('check the Skavio API key');
  });

  const CASES: [string, Record<string, unknown>, string][] = [
    ['invoice_extract', { file: file('invoice.pdf') }, 'flow-extract'],
    ['ocr', { file: file('scan.png'), output: 'text' }, 'ocr-txt'],
    ['ocr', { file: file('scan.png'), output: 'pdf' }, 'ocr-pdf'],
    ['transcribe', { file: file('talk.mp3'), output_format: 'srt' }, 'transcribe'],
    ['meeting_minutes', { file: file('meeting.m4a') }, 'meeting'],
    ['pdf_to_word', { file: file('doc.pdf') }, 'docx'],
    ['office_to_pdf', { file: file('doc.docx') }, 'pdf'],
    ['pdf_merge', { files: [{ file: file('b.pdf') }, { file: file('a.pdf') }] }, 'pdf-merge'],
    ['pdf_compress', { file: file('doc.pdf') }, 'pdf-compress'],
    ['image_compress', { file: file('img.png'), level: 'strong', format: 'webp' }, 'image-compress'],
    ['image_to_pdf', { file: file('img.heic') }, 'pdf'],
  ];
  it.each(CASES)('%s runs %s end to end', async (name, props, operation) => {
    const { out, written } = await run(name, props);
    const job = api.created[0];
    expect(job.spec['operation']).toBe(operation);
    expect(job.spec['max_credits']).toBe(3 * (job.spec['upload_ids'] as string[]).length);
    expect(job.idem).toBe(`ap-${name}-${(job.spec['upload_ids'] as string[]).join('-')}`);
    expect(out['status']).toBe('completed');
    expect(out['files'].length).toBeGreaterThan(0);
    expect(written).toEqual(out['files'].map((f: { name: string }) => f.name));
    expect(api.requests.some((r) => r.method === HttpMethod.DELETE)).toBe(true);
  });

  it('keeps upload names and merge order', async () => {
    await run('pdf_merge', { files: [{ file: file('b.pdf') }, { file: file('a.pdf') }, { file: file('c.pdf') }] });
    expect((api.created[0].spec['upload_ids'] as string[]).map((id) => api.uploads[id])).toEqual(['b.pdf', 'a.pdf', 'c.pdf']);
  });

  it('rejects a merge with one file before uploading', async () => {
    await expect(run('pdf_merge', { files: [{ file: file('a.pdf') }] })).rejects.toThrow('needs 2–20 file(s), got 1');
    expect(api.requests).toHaveLength(0);
  });

  it('two calls in the same flow run get different idempotency keys (loops)', async () => {
    await run('pdf_compress', { file: file('one.pdf') });
    await run('pdf_compress', { file: file('two.pdf') });
    expect(api.created[0].idem).not.toBe(api.created[1].idem);
    expect(api.created.map((c) => api.uploads[(c.spec['upload_ids'] as string[])[0]])).toEqual(['one.pdf', 'two.pdf']);
  });

  it('passes options with defaults and the invoice field list', async () => {
    await run('image_compress', { file: file('img.png') });
    expect(api.created[0].spec['options']).toEqual({ level: 'balanced', format: 'webp' });
    await run('invoice_extract', { file: file('inv.pdf') });
    expect(api.created[1].spec['fields']).toContain('vat_total');
  });

  it('maps invoice fields and text output', async () => {
    const inv = (await run('invoice_extract', { file: file('inv.pdf') })).out;
    expect(inv['invoice']).toEqual({ supplier: 'Synthetic s.r.o.', total: 121 });
    const tr = (await run('transcribe', { file: file('talk.mp3') })).out;
    expect(tr['text']).toBe('CONTENT transcript.srt');
  });

  it('never sends the API key to the signed storage host; every API call has the User-Agent', async () => {
    await run('meeting_minutes', { file: file('meeting.m4a') });
    const storage = api.requests.filter((r) => new URL(r.url).host === 'storage.example');
    expect(storage).toHaveLength(3);
    for (const r of storage) expect(r.headers?.['Authorization']).toBeUndefined();
    for (const r of api.requests.filter((x) => x.url.startsWith(BASE))) expect(r.headers?.['User-Agent']).toBe('skavio-activepieces/0.1.0');
  });

  it('long job returns job_id and a hint; Get Job Result fetches it later', async () => {
    const out = await runSkavioJob(DEFS['meeting_minutes'], KEY, [{ filename: 'slow.m4a', data: Buffer.from('x') }], {},
      { waitMs: 0, pollMs: 1, sleep: async () => undefined });
    expect(out.status).toBe('processing');
    expect(out.message).toContain('Get Job Result');
    api.jobs[out.job_id].need = 0;
    const res = (await run('get_job_result', { jobId: out.job_id })).out;
    expect(res['status']).toBe('completed');
    expect(res['files']).toHaveLength(3);
    expect(res['text']).toBe('CONTENT meeting-report.txt');
  });

  it('reports failed jobs and API errors with the Skavio message', async () => {
    await expect(run('pdf_compress', { file: file('failjob.pdf') })).rejects.toThrow('failed: Synthetic failure');
    await expect(run('pdf_compress', { file: file('nocredit.pdf') })).rejects.toThrow('(402): Not enough credits. (not enough Skavio credits');
  });

  it('retries 429 with back-off', async () => {
    let first = true;
    const original = sendRequest.getMockImplementation();
    sendRequest.mockImplementation(async (req: Req) => {
      if (first && req.url.endsWith('/v1/uploads')) { first = false; throw new HttpError({}, { status: 429, responseBody: { detail: 'slow down' } }); }
      return original?.(req);
    });
    const sleeps: number[] = [];
    const out = await runSkavioJob(DEFS['pdf_compress'], KEY, [{ filename: 'a.pdf', data: Buffer.from('x') }], {},
      { waitMs: 1000, pollMs: 1, sleep: async (ms) => { sleeps.push(ms); } });
    expect(out.status).toBe('completed');
    expect(sleeps[0]).toBe(5000);
  });
});
