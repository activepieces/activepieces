import { createHmac } from 'crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { castmagic } from '../src';
import { askAboutRecordingsAction } from '../src/lib/actions/ask-about-recordings';
import { findRecordingsAction } from '../src/lib/actions/find-recordings';
import { getImportAction } from '../src/lib/actions/get-import';
import { getOutputAction } from '../src/lib/actions/get-output';
import { getRecordingAction } from '../src/lib/actions/get-recording';
import { getTranscriptAction } from '../src/lib/actions/get-transcript';
import { getUrlTranscriptionAction } from '../src/lib/actions/get-url-transcription';
import { importMediaAction } from '../src/lib/actions/import-media';
import { listOutputsAction } from '../src/lib/actions/list-outputs';
import { runPromptAction } from '../src/lib/actions/run-prompt';
import { searchAction } from '../src/lib/actions/search';
import { transcribeUrlAction } from '../src/lib/actions/transcribe-url';
import { uploadRecordingAction } from '../src/lib/actions/upload-recording';
import { castmagicAuth } from '../src/lib/auth';
import { castmagicEventTriggers } from '../src/lib/triggers/events';
import { newRecordingTrigger } from '../src/lib/triggers/new-recording';
import { API_KEY, call, makeContext, makeStore, requests, stubApi } from './helpers';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const RECORDING = {
  id: 'rec1',
  title: 'Episode 12',
  space: { id: 'sp1', name: 'Acme Podcast' },
  created_at: '2026-08-21T22:00:00Z',
  published_at: null,
  source_published_at: '2026-08-20T14:00:00Z',
  language: 'en',
  labels: ['Launch', { name: 'Season 2' }],
  media: { kind: 'audio', size_bytes: 1024, variants: { hd: 'x' } },
  transcript_status: 'completed',
  duration_minutes: 42,
  has_transcript: true,
  number: 12,
  episode_number: 12,
  episode_suffix: null,
  season_number: 2,
  rss: { guid: 'acme-ep-12', published_at: '2026-08-20T14:00:00Z', episode_number: 12 },
};

const RECORDING_ROW = {
  id: 'rec1',
  title: 'Episode 12',
  space_id: 'sp1',
  space_name: 'Acme Podcast',
  created_at: '2026-08-21T22:00:00Z',
  published_at: null,
  source_published_at: '2026-08-20T14:00:00Z',
  language: 'en',
  transcript_status: 'completed',
  has_transcript: true,
  duration_minutes: 42,
  number: 12,
  episode_number: 12,
  episode_suffix: null,
  season_number: 2,
  labels: 'Launch, Season 2',
  rss_guid: 'acme-ep-12',
  rss_published_at: '2026-08-20T14:00:00Z',
  rss_episode_number: 12,
  media_kind: 'audio',
  media_size_bytes: 1024,
};

const UPLOAD_URL = 'https://storage.googleapis.com/castmagic/obj_1';

describe('piece', () => {
  it('tags every action and trigger for the builder and for agents', () => {
    const actions = Object.values(castmagic.actions()).filter((action) => action.name !== 'custom_api_call');
    expect(actions.map((action) => action.name).sort()).toEqual([
      'ask_about_recordings',
      'find_recordings',
      'get_import',
      'get_output',
      'get_recording',
      'get_transcript',
      'get_url_transcription',
      'import_media',
      'list_outputs',
      'run_prompt',
      'search',
      'transcribe_url',
      'upload_recording',
    ]);
    for (const action of actions) {
      expect(action.audience, action.name).toBe('both');
      expect(action.classification, action.name).toBeDefined();
      expect(action.aiMetadata?.description?.length, action.name).toBeGreaterThan(40);
      expect(typeof action.aiMetadata?.idempotent, action.name).toBe('boolean');
    }
    expect(Object.keys(castmagic.actions())).toContain('custom_api_call');
    const triggers = Object.values(castmagic.triggers());
    expect(triggers.map((trigger) => trigger.name).sort()).toEqual(['new_recording', 'output_completed', 'transcript_completed']);
    for (const trigger of triggers) {
      expect(trigger.classification, trigger.name).toBe('READ');
      expect(trigger.aiMetadata?.description?.length, trigger.name).toBeGreaterThan(40);
      expect(trigger.sampleData, trigger.name).toMatchObject({ space_id: 'a1b2c3d4-0000-0000-0000-000000000001' });
    }
  });
});

describe('connection', () => {
  it('checks the key by listing spaces with it as a bearer token', async () => {
    const calls = stubApi({ 'GET /spaces': { spaces: [], count: 0 } });
    expect(await call({ fn: castmagicAuth.validate, ctx: { auth: API_KEY } })).toEqual({ valid: true });
    expect(requests(calls)).toEqual(['GET /spaces']);
    expect(calls[0].headers['authorization']).toBe(`Bearer ${API_KEY}`);
  });

  it('says so when the plan has no API access', async () => {
    stubApi({ 'GET /spaces': { status: 403, body: { error: 'Your plan does not include API access.' } } });
    expect(await call({ fn: castmagicAuth.validate, ctx: { auth: API_KEY } })).toEqual({
      valid: false,
      error: expect.stringContaining('Your Castmagic plan does not include API access. The API needs an active Starter plan or higher'),
    });
  });
});

describe('errors from Castmagic', () => {
  it.each([
    [{ status: 401, body: { error: 'Unauthorized' } }, 'Castmagic did not accept the API key'],
    [
      { status: 403, body: { error: 'Upgrade to Team to use generation.', required_tier: 'automation', current_tier: 'core' } },
      'Castmagic refused this: it needs the "automation" API tier, which comes with the Team plan and up. Your plan gives the "core" tier. Upgrade the Castmagic plan to use this step. Castmagic said: Upgrade to Team to use generation.',
    ],
    [{ status: 403, body: { required_tier: 'platform' } }, 'it needs the "platform" API tier, which comes with the Business plan and up. Upgrade'],
    [{ status: 403, body: { error: 'Your plan does not include API access.' } }, 'The API needs an active Starter plan or higher (the "core" tier)'],
    [{ status: 403, body: { error: "your plan's recurring prompt limit has been reached" } }, "Castmagic refused the request: your plan's recurring prompt limit has been reached"],
    [{ status: 404, body: { error: 'Recording not found: rec1' } }, 'Castmagic refused the request: Recording not found: rec1'],
    [{ status: 404, body: {} }, 'Castmagic could not find that. Check the ID'],
    [{ status: 422, body: { error: 'upload not found in storage' } }, 'Castmagic refused the request: upload not found in storage'],
    [{ status: 400, body: { errors: { url: ['must be a valid url'], id: 'not found' }, valid: false } }, 'Castmagic refused the request: url must be a valid url; id not found'],
    [{ status: 402, body: { error: 'storage limit exceeded' } }, 'Castmagic refused the request because of a plan limit: storage limit exceeded'],
    [{ status: 402, body: {} }, 'Castmagic refused the request because of a plan limit, such as storage or transcription minutes.'],
    [{ status: 429, body: { error: 'rate limited' } }, 'Castmagic rate limit reached (60, 300 or 1,000 requests a minute, by plan). Try again in a minute.'],
    [{ status: 500, body: 'oops' }, 'Castmagic answered with HTTP 500.'],
  ])('explains %j', async (reply, message) => {
    stubApi({ 'GET /recordings/rec1': reply });
    const failure = call({ fn: getRecordingAction.run, ctx: makeContext({ props: { recordingId: 'rec1' } }) });
    await expect(failure).rejects.toThrow(message);
    await expect(failure).rejects.not.toThrow(API_KEY);
  });
});

describe('imports and uploads', () => {
  const IMPORT = { import_id: 'imp_1', status: 'queued', source: 'url', url: 'https://youtu.be/x', title: null, progress: 0, error: null, recording_id: null };

  it('import_media sends the link, space and title and returns the import', async () => {
    const calls = stubApi({ 'POST /imports': { status: 202, body: IMPORT } });
    const result = await call({
      fn: importMediaAction.run,
      ctx: makeContext({ props: { url: ' https://youtu.be/x ', spaceId: 'sp1', title: 'Launch' } }),
    });
    expect(calls[0].headers['authorization']).toBe(`Bearer ${API_KEY}`);
    expect(calls[0].body).toEqual({ url: 'https://youtu.be/x', space_id: 'sp1', title: 'Launch' });
    expect(result).toEqual(IMPORT);

    await call({ fn: importMediaAction.run, ctx: makeContext({ props: { url: 'https://youtu.be/x', title: ' ' } }) });
    expect(calls[1].body).toEqual({ url: 'https://youtu.be/x' });
  });

  it('get_import reads the import by its ID', async () => {
    const calls = stubApi({ 'GET /imports/imp_1': { ...IMPORT, status: 'completed', progress: 1, recording_id: 'rec1' } });
    const result = await call({ fn: getImportAction.run, ctx: makeContext({ props: { importId: 'imp_1' } }) });
    expect(requests(calls)).toEqual(['GET /imports/imp_1']);
    expect(result).toMatchObject({ import_id: 'imp_1', status: 'completed', recording_id: 'rec1' });
  });

  it('upload_recording reserves, sends the bytes without the key, then creates the recording', async () => {
    const calls = stubApi({
      'POST /uploads': { status: 201, body: { object_id: 'obj_1', upload_url: `${UPLOAD_URL}?X-Goog-Signature=abc`, upload_url_expires_in_seconds: 1800, space_id: 'sp1' } },
      [`PUT ${UPLOAD_URL}`]: '',
      'POST /recordings': { status: 201, body: { recording: { ...RECORDING, transcript_status: 'queued', has_transcript: false, duration_minutes: null } } },
    });
    const result = await call({
      fn: uploadRecordingAction.run,
      ctx: makeContext({
        props: {
          file: { filename: 'Interview.M4A', data: Buffer.from('12345'), extension: 'm4a' },
          spaceId: 'sp1',
          title: 'Interview',
          language: 'en',
          speakersExpected: 2,
          contextPrompt: 'A chat about pricing',
        },
      }),
    });
    expect(requests(calls)).toEqual(['POST /uploads', `PUT ${UPLOAD_URL}`, 'POST /recordings']);
    expect(calls[0].body).toEqual({ filename: 'Interview.M4A', content_type: 'audio/mp4', content_size: 5, space_id: 'sp1', title: 'Interview' });
    expect(calls[1].query).toEqual({ 'X-Goog-Signature': 'abc' });
    expect(calls[1].headers['content-type']).toBe('audio/mp4');
    expect(calls[1].headers['authorization']).toBeUndefined();
    expect(calls[1].body).toEqual({ bytes: 5 });
    expect(calls[2].body).toEqual({
      object_id: 'obj_1',
      space_id: 'sp1',
      title: 'Interview',
      language: 'en',
      speakers_expected: 2,
      context_prompt: 'A chat about pricing',
    });
    expect(result).toEqual({ ...RECORDING_ROW, transcript_status: 'queued', has_transcript: false, duration_minutes: null });
  });

  it.each([
    [{ filename: 'voice.ogg', data: Buffer.from('1') }, 'Castmagic cannot take a .ogg file. Supported formats: aac, m4a, mp3, mp4, mpeg and wav.'],
    [{ filename: 'voice', data: Buffer.from('1') }, 'Castmagic cannot take a file without an extension'],
    [{ filename: 'voice.mp3', data: Buffer.alloc(0) }, 'The file is empty'],
  ])('upload_recording refuses %j before calling Castmagic', async (file, message) => {
    const calls = stubApi({});
    await expect(call({ fn: uploadRecordingAction.run, ctx: makeContext({ props: { file } }) })).rejects.toThrow(message);
    expect(calls).toHaveLength(0);
  });

  it('upload_recording says the file arrived when the recording could not be made', async () => {
    stubApi({
      'POST /uploads': { status: 201, body: { object_id: 'obj_1', upload_url: UPLOAD_URL } },
      [`PUT ${UPLOAD_URL}`]: '',
      'POST /recordings': { status: 422, body: { error: 'upload not found in storage' } },
    });
    await expect(
      call({ fn: uploadRecordingAction.run, ctx: makeContext({ props: { file: { filename: 'a.wav', data: Buffer.from('1') } } }) })
    ).rejects.toThrow('The file was uploaded, but Castmagic did not make a recording from it. Castmagic refused the request: upload not found in storage');
  });

  it('upload_recording explains a refused storage upload without leaking the link', async () => {
    stubApi({
      'POST /uploads': { status: 201, body: { object_id: 'obj_1', upload_url: `${UPLOAD_URL}?X-Goog-Signature=abc` } },
      [`PUT ${UPLOAD_URL}`]: { status: 403, body: '<Error><Code>ExpiredToken</Code></Error>' },
    });
    const failure = call({ fn: uploadRecordingAction.run, ctx: makeContext({ props: { file: { filename: 'a.wav', data: Buffer.from('1') } } }) });
    await expect(failure).rejects.toThrow("The file could not be sent to Castmagic's storage (HTTP 403).");
    await expect(failure).rejects.not.toThrow('X-Goog-Signature');
  });
});

describe('recordings', () => {
  it('get_recording returns the recording as flat fields', async () => {
    const calls = stubApi({ 'GET /recordings/rec1': { recording: RECORDING } });
    const result = await call({ fn: getRecordingAction.run, ctx: makeContext({ props: { spaceId: 'sp1', recordingId: 'rec1' } }) });
    expect(calls[0].query).toEqual({});
    expect(result).toEqual(RECORDING_ROW);
  });

  it('find_recordings follows the cursor until it has as many as asked for', async () => {
    const page = ({ count, cursor }: { count: number; cursor: string | null }) => ({
      recordings: Array.from({ length: count }, (_, index) => ({ ...RECORDING, id: `rec${index}` })),
      count,
      next_cursor: cursor,
    });
    const calls = stubApi({ 'GET /recordings': [page({ count: 100, cursor: 'cur1' }), page({ count: 60, cursor: 'cur2' })] });
    const result = await call({
      fn: findRecordingsAction.run,
      ctx: makeContext({ props: { spaceId: 'sp1', query: 'pricing', limit: 150 } }),
    });
    expect(calls.map((item) => item.query)).toEqual([
      { space_id: 'sp1', query: 'pricing', limit: '100' },
      { space_id: 'sp1', query: 'pricing', limit: '50', cursor: 'cur1' },
    ]);
    expect(result).toHaveLength(150);
    expect(result).toEqual(expect.arrayContaining([expect.objectContaining({ space_name: 'Acme Podcast', rss_guid: 'acme-ep-12' })]));
  });

  it('find_recordings stops at the last page and gives every row the same keys', async () => {
    const fresh = { ...RECORDING, id: 'rec2', title: 'Upload', rss: null, labels: [], transcript_status: null, duration_minutes: null };
    const calls = stubApi({ 'GET /recordings': { recordings: [RECORDING, fresh], count: 2, next_cursor: null } });
    const result = await call({ fn: findRecordingsAction.run, ctx: makeContext({ props: {} }) });
    expect(calls).toHaveLength(1);
    expect(calls[0].query).toEqual({ limit: '25' });
    expect(Array.isArray(result) ? result.map((row) => Object.keys(row)) : []).toEqual([Object.keys(RECORDING_ROW), Object.keys(RECORDING_ROW)]);
    expect(result).toEqual([RECORDING_ROW, expect.objectContaining({ id: 'rec2', labels: '', rss_guid: null, transcript_status: null, duration_minutes: null })]);
  });

  it('list_outputs filters by type and returns one flat row per output', async () => {
    const calls = stubApi({
      'GET /recordings/rec1/outputs': {
        recording_id: 'rec1',
        recording_title: 'Episode 12',
        outputs: [{ id: 'o1', type: 'episode_overview', status: 'completed', created_at: '2026-08-21T22:05:00Z', text: '## Overview' }],
        count: 1,
      },
    });
    const result = await call({ fn: listOutputsAction.run, ctx: makeContext({ props: { recordingId: 'rec1', type: 'episode_overview' } }) });
    expect(calls[0].query).toEqual({ type: 'episode_overview' });
    expect(result).toEqual([
      { id: 'o1', type: 'episode_overview', status: 'completed', created_at: '2026-08-21T22:05:00Z', text: '## Overview', recording_id: 'rec1', recording_title: 'Episode 12' },
    ]);
  });
});

describe('get_transcript', () => {
  it('returns plain text', async () => {
    const calls = stubApi({ 'GET /recordings/rec1/transcript': 'Host: Welcome back.' });
    const result = await call({ fn: getTranscriptAction.run, ctx: makeContext({ props: { recordingId: 'rec1', format: 'txt' } }) });
    expect(calls[0].query).toEqual({ format: 'txt' });
    expect(result).toEqual({
      recording_id: 'rec1',
      format: 'txt',
      text: 'Host: Welcome back.',
      file: null,
      transcript_id: null,
      status: null,
      duration_minutes: null,
      language: null,
      utterances: [],
    });
  });

  it('returns speaker turns as rows with the joined text', async () => {
    stubApi({
      'GET /recordings/rec1/transcript': {
        recording_id: 'rec1',
        id: 't1',
        status: 'completed',
        duration_minutes: 42,
        language: 'en',
        utterances: [
          { id: 'u1', speaker: 'A', start: 6170, end: 27270, text: 'Welcome back.', exclude: false, words: [{ start: 6170, end: 6382, text: 'Welcome' }] },
          { id: 'u2', speaker: 'B', start: 27300, end: 30000, text: 'Glad to be here.', exclude: true, words: [] },
        ],
      },
    });
    const result = await call({ fn: getTranscriptAction.run, ctx: makeContext({ props: { recordingId: 'rec1', format: 'json' } }) });
    expect(result).toEqual({
      recording_id: 'rec1',
      format: 'json',
      transcript_id: 't1',
      status: 'completed',
      duration_minutes: 42,
      language: 'en',
      text: 'Welcome back.\nGlad to be here.',
      file: null,
      utterances: [
        { id: 'u1', speaker: 'A', start_ms: 6170, end_ms: 27270, text: 'Welcome back.', exclude: false },
        { id: 'u2', speaker: 'B', start_ms: 27300, end_ms: 30000, text: 'Glad to be here.', exclude: true },
      ],
    });
  });

  it('saves a PDF as a file', async () => {
    const calls = stubApi({ 'GET /recordings/rec1/transcript': { body: Buffer.from('%PDF-1.7') } });
    const write = vi.fn(async () => 'file://transcript.pdf');
    const result = await call({
      fn: getTranscriptAction.run,
      ctx: makeContext({ props: { recordingId: 'rec1', format: 'pdf' }, extra: { files: { write } } }),
    });
    expect(calls[0].query).toEqual({ format: 'pdf' });
    expect(write).toHaveBeenCalledWith({ fileName: 'transcript-rec1.pdf', data: Buffer.from('%PDF-1.7') });
    expect(result).toMatchObject({ format: 'pdf', file: 'file://transcript.pdf', text: null });
  });

  it('passes on that the transcript is not ready', async () => {
    stubApi({ 'GET /recordings/rec1/transcript': { status: 400, body: { error: 'transcript is not ready (status: processing)' } } });
    await expect(call({ fn: getTranscriptAction.run, ctx: makeContext({ props: { recordingId: 'rec1', format: 'srt' } }) })).rejects.toThrow(
      'Castmagic refused the request: transcript is not ready (status: processing)'
    );
  });

  it('says how to unlock a transcript that went over the plan minutes', async () => {
    const reason = "This transcript exceeded your plan's included usage by 40 minute(s). Apply available usage with POST /v1/recordings/rec1/transcript/unlock, or upgrade your plan in Castmagic and then unlock it.";
    stubApi({ 'GET /recordings/rec1/transcript': { status: 402, body: { error: reason } } });
    await expect(call({ fn: getTranscriptAction.run, ctx: makeContext({ props: { recordingId: 'rec1', format: 'txt' } }) })).rejects.toThrow(
      `Castmagic refused the request because of a plan limit: ${reason} Open the recording in Castmagic and unlock the transcript, or call POST /recordings/rec1/transcript/unlock with a Custom API Call step.`
    );
  });
});

describe('run_prompt', () => {
  const STARTED = { status: 202, body: { output_id: 'o1', output_type: 'dynamic', prompt_id: 'p1', status: 'queued' } };
  const output = ({ status, text = null }: { status: string; text?: string | null }) => ({
    output: { id: 'o1', type: 'dynamic', status, created_at: '2026-08-21T22:05:00Z', text, recording_id: 'rec1' },
  });

  it.each([
    [{ recordingId: 'rec1', promptId: 'p1', prompt: 'Write a post' }, 'Choose a Saved Prompt or fill in Prompt Text, not both'],
    [{ recordingId: 'rec1', prompt: '  ' }, 'Choose a Saved Prompt or fill in Prompt Text, so Castmagic knows what to write'],
  ])('refuses %j before calling Castmagic', async (props, message) => {
    const calls = stubApi({});
    await expect(call({ fn: runPromptAction.run, ctx: makeContext({ props }) })).rejects.toThrow(message);
    expect(calls).toHaveLength(0);
  });

  it('runs a saved prompt and waits for the text', async () => {
    vi.useFakeTimers();
    const calls = stubApi({ 'POST /recordings/rec1/generate': STARTED, 'GET /outputs/o1': [output({ status: 'queued' }), output({ status: 'completed', text: 'Here is your post' })] });
    const pending = call({ fn: runPromptAction.run, ctx: makeContext({ props: { recordingId: 'rec1', promptId: 'p1' } }) });
    await vi.advanceTimersByTimeAsync(10000);
    expect(await pending).toEqual({
      output_id: 'o1',
      output_type: 'dynamic',
      prompt_id: 'p1',
      recording_id: 'rec1',
      status: 'completed',
      text: 'Here is your post',
      created_at: '2026-08-21T22:05:00Z',
      timed_out: false,
      note: null,
    });
    expect(calls[0].body).toEqual({ prompt_id: 'p1' });
    expect(requests(calls)).toEqual(['POST /recordings/rec1/generate', 'GET /outputs/o1', 'GET /outputs/o1']);
  });

  it('gives up waiting after 4 minutes without failing the step', async () => {
    vi.useFakeTimers();
    const calls = stubApi({ 'POST /recordings/rec1/generate': STARTED, 'GET /outputs/o1': output({ status: 'queued' }) });
    const pending = call({ fn: runPromptAction.run, ctx: makeContext({ props: { recordingId: 'rec1', prompt: 'Write a post', wait: true } }) });
    await vi.advanceTimersByTimeAsync(300000);
    expect(await pending).toMatchObject({ output_id: 'o1', status: 'queued', text: null, timed_out: true, note: expect.stringContaining('Use Get Output') });
    expect(calls).toHaveLength(49);
  });

  it('returns at once when told not to wait', async () => {
    const calls = stubApi({ 'POST /recordings/rec1/generate': STARTED });
    const result = await call({ fn: runPromptAction.run, ctx: makeContext({ props: { recordingId: 'rec1', prompt: ' Write a post ', wait: false } }) });
    expect(calls).toHaveLength(1);
    expect(calls[0].body).toEqual({ prompt: 'Write a post' });
    expect(result).toMatchObject({ output_id: 'o1', status: 'queued', text: null, timed_out: false, note: expect.stringContaining('Get Output') });
  });

  it('fails when Castmagic could not write the output', async () => {
    vi.useFakeTimers();
    stubApi({ 'POST /recordings/rec1/generate': STARTED, 'GET /outputs/o1': output({ status: 'failed' }) });
    const pending = call({ fn: runPromptAction.run, ctx: makeContext({ props: { recordingId: 'rec1', promptId: 'p1' } }) });
    const failure = expect(pending).rejects.toThrow('Castmagic did not finish the output (status: failed)');
    await vi.advanceTimersByTimeAsync(5000);
    await failure;
  });

  it('get_output reads one output', async () => {
    stubApi({ 'GET /outputs/o1': output({ status: 'completed', text: 'Here is your post' }) });
    expect(await call({ fn: getOutputAction.run, ctx: makeContext({ props: { outputId: ' o1 ' } }) })).toEqual({
      id: 'o1',
      type: 'dynamic',
      status: 'completed',
      created_at: '2026-08-21T22:05:00Z',
      text: 'Here is your post',
      recording_id: 'rec1',
    });
  });
});

describe('ask, search and URL transcription', () => {
  it('ask_about_recordings sends the question and waits for the answer', async () => {
    vi.useFakeTimers();
    const calls = stubApi({
      'POST /chat': { status: 202, body: { chat_id: 'c1', status: 'queued' } },
      'GET /chat/c1': { chat_id: 'c1', status: 'completed', answer: 'Price was the main objection.', recording_ids: ['rec1', 'rec2'] },
    });
    const pending = call({
      fn: askAboutRecordingsAction.run,
      ctx: makeContext({ props: { message: 'What were the objections?', recordingIds: ['rec1', 'rec2'] } }),
    });
    await vi.advanceTimersByTimeAsync(5000);
    expect(await pending).toEqual({
      chat_id: 'c1',
      status: 'completed',
      answer: 'Price was the main objection.',
      recording_ids: 'rec1, rec2',
      timed_out: false,
      note: null,
    });
    expect(calls[0].body).toEqual({ message: 'What were the objections?', recording_ids: ['rec1', 'rec2'] });
  });

  it.each([[[]], [Array.from({ length: 11 }, (_, index) => `rec${index}`)]])('ask_about_recordings refuses %j recordings', async (recordingIds) => {
    const calls = stubApi({});
    await expect(call({ fn: askAboutRecordingsAction.run, ctx: makeContext({ props: { message: 'Hi', recordingIds } }) })).rejects.toThrow(
      'Choose between 1 and 10 recordings'
    );
    expect(calls).toHaveLength(0);
  });

  it('search sends the filters and gives every match the same keys', async () => {
    const calls = stubApi({
      'GET /search': {
        query: 'pricing',
        results: [
          { kind: 'transcript', recording_id: 'rec1', recording_title: 'Episode 12', space: 'Acme Podcast', speaker: 'Host', start_ms: 154000, snippet: '...pricing...' },
          { kind: 'recording', recording_id: 'rec2', recording_title: 'Pricing teardown', space: 'Acme Podcast' },
        ],
        counts: { transcripts: 1, recordings: 1, content: 0 },
      },
    });
    const result = await call({ fn: searchAction.run, ctx: makeContext({ props: { query: 'pricing', category: 'all', spaceId: 'sp1', limit: 99 } }) });
    expect(calls[0].query).toEqual({ query: 'pricing', category: 'all', space_id: 'sp1', limit: '25' });
    expect(result).toEqual([
      { kind: 'transcript', recording_id: 'rec1', recording_title: 'Episode 12', space: 'Acme Podcast', speaker: 'Host', start_ms: 154000, output_type: null, snippet: '...pricing...' },
      { kind: 'recording', recording_id: 'rec2', recording_title: 'Pricing teardown', space: 'Acme Podcast', speaker: null, start_ms: null, output_type: null, snippet: null },
    ]);
  });

  it('transcribe_url starts a transcription, and get_url_transcription reads it', async () => {
    const calls = stubApi({
      'POST /transcripts': { status: 201, body: { id: 't9', status: 'queued' } },
      'GET /transcripts/t9': { id: 't9', status: 'completed', audio_duration: 42, utterances: [{ speaker: 'A', start: 0, end: 900, text: 'Hello.', confidence: 1 }] },
      'GET /transcripts/nope': { errors: { id: 'not found' } },
    });
    expect(
      await call({ fn: transcribeUrlAction.run, ctx: makeContext({ props: { url: 'https://cdn.example.com/a.mp3', languageCode: 'de', boostedWords: ['Castmagic', ''] } }) })
    ).toEqual({ id: 't9', status: 'queued' });
    expect(calls[0].body).toEqual({ url: 'https://cdn.example.com/a.mp3', language_code: 'de', boosted_words: ['Castmagic'] });
    expect(await call({ fn: getUrlTranscriptionAction.run, ctx: makeContext({ props: { transcriptId: 't9' } }) })).toEqual({
      id: 't9',
      status: 'completed',
      audio_duration_minutes: 42,
      error: null,
      text: 'Hello.',
      utterances: [{ speaker: 'A', start_ms: 0, end_ms: 900, text: 'Hello.', confidence: 1 }],
    });
    await expect(call({ fn: getUrlTranscriptionAction.run, ctx: makeContext({ props: { transcriptId: 'nope' } }) })).rejects.toThrow(
      'Castmagic could not find that transcription'
    );
  });
});

describe('dropdowns', () => {
  const auth = { secret_text: API_KEY };

  it('lists spaces by name', async () => {
    stubApi({ 'GET /spaces': { spaces: [{ id: 'sp1', name: 'Acme Podcast', language: 'en' }], count: 1 } });
    expect(await call({ fn: getRecordingAction.props.spaceId.options, ctx: { auth } })).toEqual({
      options: [{ label: 'Acme Podcast', value: 'sp1' }],
      disabled: false,
    });
  });

  it('lists the recordings of the chosen space by title and date', async () => {
    const calls = stubApi({ 'GET /recordings': { recordings: [RECORDING, { id: 'rec2', title: null }], count: 2, next_cursor: null } });
    expect(await call({ fn: getRecordingAction.props.recordingId.options, ctx: { auth, spaceId: 'sp1' } })).toEqual({
      options: [
        { label: 'Episode 12 (2026-08-21)', value: 'rec1' },
        { label: 'Untitled', value: 'rec2' },
      ],
      disabled: false,
    });
    expect(calls[0].query).toEqual({ limit: '100', space_id: 'sp1' });
  });

  it('lists the saved prompts of the chosen space', async () => {
    const calls = stubApi({
      'GET /prompts': [
        { space: { id: 'sp1' }, prompts: [{ id: 'p1', name: 'LinkedIn post', type: 'dynamic', disabled: false }, { id: 'p2', name: 'Old', disabled: true }], count: 2 },
        { count: 0, space: { id: 'sp0', name: 'Default' }, prompts: [] },
      ],
    });
    expect(await call({ fn: runPromptAction.props.promptId.options, ctx: { auth, spaceId: 'sp1' } })).toEqual({
      options: [
        { label: 'LinkedIn post', value: 'p1' },
        { label: 'Old (disabled)', value: 'p2' },
      ],
      disabled: false,
    });
    expect(calls[0].query).toEqual({ space_id: 'sp1' });
    expect(await call({ fn: runPromptAction.props.promptId.options, ctx: { auth } })).toEqual({
      options: [],
      disabled: true,
      placeholder: 'This space has no saved prompts. Write the prompt text instead.',
    });
    expect(calls[1].query).toEqual({});
  });

  it('explains an empty, unconnected or refused list instead of failing', async () => {
    expect(await call({ fn: getRecordingAction.props.spaceId.options, ctx: {} })).toEqual({
      options: [],
      disabled: true,
      placeholder: 'Please connect your Castmagic account first',
    });
    stubApi({ 'GET /recordings': { recordings: [], count: 0, next_cursor: null } });
    expect(await call({ fn: askAboutRecordingsAction.props.recordingIds.options, ctx: { auth } })).toEqual({
      options: [],
      disabled: true,
      placeholder: 'No recordings found. Import or upload one first.',
    });
    stubApi({ 'GET /spaces': { status: 403, body: { error: 'Your plan does not include API access.' } } });
    expect(await call({ fn: getRecordingAction.props.spaceId.options, ctx: { auth } })).toMatchObject({
      options: [],
      disabled: true,
      placeholder: expect.stringContaining('Your Castmagic plan does not include API access'),
    });
  });
});

describe('instant triggers', () => {
  const SECRET = 'whsec_test';
  const trigger = castmagicEventTriggers.find((item) => item.name === 'transcript_completed');
  const outputTrigger = castmagicEventTriggers.find((item) => item.name === 'output_completed');
  const event = {
    id: 'b7d3',
    event: 'transcript.completed',
    created_at: '2026-08-21T22:00:00Z',
    data: { transcript_id: 't1', recording_id: 'rec1', space_id: 'sp1', duration_minutes: 42 },
  };

  function delivery({ body = event, secret = SECRET }: { body?: Record<string, unknown>; secret?: string }) {
    const rawBody = JSON.stringify(body);
    const signature = createHmac('sha256', secret).update(rawBody).digest('hex');
    return { body, rawBody, headers: { 'x-castmagic-signature': `sha256=${signature}`, 'x-castmagic-attempt': '1' }, queryParams: {} };
  }

  async function enabled() {
    const calls = stubApi({
      'POST /webhooks': { status: 201, body: { webhook: { id: 'wh1', url: 'https://flows.example.com/hook/1', event: 'transcript.completed', secret: SECRET } } },
      'DELETE /webhooks/wh1': { deleted: true, id: 'wh1' },
    });
    const store = makeStore();
    await call({ fn: trigger?.onEnable, ctx: makeContext({ extra: { store, webhookUrl: 'https://flows.example.com/hook/1' } }) });
    return { calls, store };
  }

  function run({ store, payload, spaceId }: { store: ReturnType<typeof makeStore>; payload: unknown; spaceId?: string }) {
    return call({ fn: trigger?.run, ctx: makeContext({ props: { spaceId }, extra: { store, payload } }) });
  }

  it('registers a webhook for its one event and keeps the secret in the store', async () => {
    const { calls, store } = await enabled();
    expect(requests(calls)).toEqual(['POST /webhooks']);
    expect(calls[0].body).toEqual({ url: 'https://flows.example.com/hook/1', event: 'transcript.completed' });
    expect(store.data.get('castmagic_webhook')).toEqual({ id: 'wh1', secret: SECRET });

    await call({ fn: trigger?.onEnable, ctx: makeContext({ extra: { store, webhookUrl: 'https://flows.example.com/hook/1' } }) });
    expect(requests(calls)).toEqual(['POST /webhooks', 'DELETE /webhooks/wh1', 'POST /webhooks']);
  });

  it('explains that webhooks need the Team plan when Castmagic refuses to register one', async () => {
    stubApi({ 'POST /webhooks': { status: 403, body: { error: 'Upgrade to Team.', required_tier: 'automation', current_tier: 'core' } } });
    const store = makeStore();
    await expect(
      call({ fn: outputTrigger?.onEnable, ctx: makeContext({ extra: { store, webhookUrl: 'https://flows.example.com/hook/1' } }) })
    ).rejects.toThrow('it needs the "automation" API tier, which comes with the Team plan and up');
    expect(store.data.size).toBe(0);
  });

  it('returns a signed event once, as flat fields without the secret', async () => {
    const { store } = await enabled();
    const first = await run({ store, payload: delivery({}) });
    expect(first).toEqual([
      {
        event_id: 'b7d3',
        event: 'transcript.completed',
        created_at: '2026-08-21T22:00:00Z',
        transcript_id: 't1',
        recording_id: 'rec1',
        space_id: 'sp1',
        duration_minutes: 42,
      },
    ]);
    expect(JSON.stringify(first)).not.toContain(SECRET);
    expect(await run({ store, payload: delivery({}) })).toEqual([]);
    expect(await run({ store, payload: delivery({ body: { ...event, id: 'c8e4' } }) })).toHaveLength(1);
  });

  it.each([
    ['a wrong secret', delivery({ secret: 'whsec_other' })],
    ['a changed body', { ...delivery({}), rawBody: JSON.stringify({ ...event, id: 'evt_2' }) }],
    ['no signature', { ...delivery({}), headers: {} }],
    ['a signature without the sha256= prefix', { ...delivery({}), headers: { 'x-castmagic-signature': delivery({}).headers['x-castmagic-signature'].slice(7) } }],
    ['no raw body', { ...delivery({}), rawBody: undefined }],
    ['another event', delivery({ body: { ...event, event: 'output.completed' } })],
  ])('ignores a delivery with %s', async (_, payload) => {
    const { store } = await enabled();
    expect(await run({ store, payload })).toEqual([]);
  });

  it('keeps only events of the chosen space, and remembers the last 50 deliveries', async () => {
    const { store } = await enabled();
    expect(await run({ store, payload: delivery({}), spaceId: 'sp2' })).toEqual([]);
    expect(await run({ store, payload: delivery({}), spaceId: 'sp1' })).toHaveLength(1);
    for (const index of Array.from({ length: 60 }, (_, item) => item)) {
      await run({ store, payload: delivery({ body: { ...event, id: `evt_${index}` } }) });
    }
    expect(store.data.get('castmagic_seen_events')).toHaveLength(50);
  });

  it('removes the webhook when disabled, also when Castmagic no longer has it', async () => {
    const { calls, store } = await enabled();
    await call({ fn: trigger?.onDisable, ctx: makeContext({ extra: { store } }) });
    expect(calls.at(-1)).toMatchObject({ method: 'DELETE', path: '/webhooks/wh1' });
    expect(store.data.size).toBe(0);

    store.data.set('castmagic_webhook', { id: 'wh9', secret: SECRET });
    stubApi({ 'DELETE /webhooks/wh9': { status: 404, body: { error: 'Webhook not found: wh9' } } });
    await call({ fn: trigger?.onDisable, ctx: makeContext({ extra: { store } }) });
    expect(store.data.size).toBe(0);
  });

  it('tests with recent transcribed recordings in the shape of the event', async () => {
    const calls = stubApi({ 'GET /recordings': { recordings: [RECORDING, { ...RECORDING, id: 'rec2', has_transcript: false }], count: 2, next_cursor: null } });
    expect(await call({ fn: trigger?.test, ctx: makeContext({ props: { spaceId: 'sp1' } }) })).toEqual([
      {
        event_id: null,
        event: 'transcript.completed',
        created_at: '2026-08-21T22:00:00Z',
        transcript_id: null,
        recording_id: 'rec1',
        space_id: 'sp1',
        duration_minutes: 42,
      },
    ]);
    expect(calls[0].query).toEqual({ limit: '5', space_id: 'sp1' });
  });

  it('tests the output trigger with recent outputs, or the sample when there are none', async () => {
    stubApi({
      'GET /recordings': { recordings: [RECORDING], count: 1, next_cursor: null },
      'GET /recordings/rec1/outputs': {
        recording_id: 'rec1',
        outputs: [
          { id: 'o1', type: 'dynamic', status: 'completed', created_at: '2026-08-21T22:05:00Z', text: 'Post' },
          { id: 'o2', type: 'dynamic', status: 'queued', created_at: '2026-08-21T22:06:00Z', text: null },
        ],
        count: 2,
      },
    });
    expect(await call({ fn: outputTrigger?.test, ctx: makeContext({}) })).toEqual([
      {
        event_id: null,
        event: 'output.completed',
        created_at: '2026-08-21T22:05:00Z',
        output_id: 'o1',
        output_type: 'dynamic',
        recording_id: 'rec1',
        space_id: 'sp1',
        prompt_id: null,
        prompt_name: null,
      },
    ]);
    stubApi({ 'GET /recordings': { recordings: [], count: 0, next_cursor: null } });
    expect(await call({ fn: outputTrigger?.test, ctx: makeContext({}) })).toEqual([outputTrigger?.sampleData]);
    expect(outputTrigger?.sampleData).toMatchObject({ event: 'output.completed', output_id: expect.any(String), prompt_name: 'LinkedIn post' });
  });
});

describe('new_recording', () => {
  const list = (ids: string[]) => ({ recordings: ids.map((id) => ({ ...RECORDING, id })), count: ids.length, next_cursor: null });

  it('remembers the newest recording when enabled and returns only newer ones', async () => {
    const calls = stubApi({ 'GET /recordings': [list(['rec2', 'rec1']), list(['rec4', 'rec3', 'rec2', 'rec1']), list(['rec4', 'rec3'])] });
    const store = makeStore();
    const ctx = makeContext({ props: { spaceId: 'sp1' }, extra: { store } });
    await call({ fn: newRecordingTrigger.onEnable, ctx });
    expect(calls[0].query).toEqual({ limit: '100', space_id: 'sp1' });
    expect(await call({ fn: newRecordingTrigger.run, ctx })).toEqual([
      { ...RECORDING_ROW, id: 'rec4' },
      { ...RECORDING_ROW, id: 'rec3' },
    ]);
    expect(await call({ fn: newRecordingTrigger.run, ctx })).toEqual([]);
  });

  it('tests with the newest recordings', async () => {
    stubApi({ 'GET /recordings': list(['rec2', 'rec1']) });
    const result = await call({ fn: newRecordingTrigger.test, ctx: makeContext({}) });
    expect(result).toEqual([
      { ...RECORDING_ROW, id: 'rec2' },
      { ...RECORDING_ROW, id: 'rec1' },
    ]);
    expect(newRecordingTrigger.sampleData).toMatchObject({ id: expect.any(String), space_name: 'Acme Podcast', rss_guid: null });
  });
});
