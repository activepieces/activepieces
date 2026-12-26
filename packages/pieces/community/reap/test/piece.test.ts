import { afterEach, describe, expect, it, vi } from 'vitest';
import { reap } from '../src';
import { addCaptionsAction } from '../src/lib/actions/add-captions';
import { createClipsAction } from '../src/lib/actions/create-clips';
import { dubVideoAction } from '../src/lib/actions/dub-video';
import { findProjectsAction } from '../src/lib/actions/find-projects';
import { getClipAction } from '../src/lib/actions/get-clip';
import { getPlanUsageAction } from '../src/lib/actions/get-plan-usage';
import { getProjectClipsAction } from '../src/lib/actions/get-project-clips';
import { getProjectStatusAction } from '../src/lib/actions/get-project-status';
import { publishClipAction } from '../src/lib/actions/publish-clip';
import { reframeVideoAction } from '../src/lib/actions/reframe-video';
import { scheduleClipAction } from '../src/lib/actions/schedule-clip';
import { transcribeVideoAction } from '../src/lib/actions/transcribe-video';
import { uploadVideoAction } from '../src/lib/actions/upload-video';
import { reapAuth } from '../src/lib/auth';
import { reapTriggers } from '../src/lib/triggers/finished';
import { API_KEY, ApiCall, call, makeContext, makeStore, stubApi } from './helpers';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const PROJECT = {
  id: 'p1',
  title: 'Keynote',
  status: 'processing',
  projectType: 'clipping',
  source: 'Youtube',
  billedDuration: 30,
  topics: ['pricing', 'launch'],
  clipDurations: [[30, 60]],
  captionsPreset: null,
  translationLanguages: [],
  metadata: { duration: 1800.5, width: 1920, height: 1080, codec: 'h264' },
  urls: {},
  createdAt: 1710000000,
  updatedAt: 1710000060,
};
const CLIP = {
  id: 'c1',
  projectId: 'p1',
  status: 'completed',
  title: 'The promise',
  clipUrl: 'https://cdn.reap.video/clips/c1.mp4',
  duration: 30.6,
  segments: [[10, 40.6]],
  viralityScore: 8.7,
  metadata: { width: 1080, height: 1920 },
  createdAt: 1710001800,
  updatedAt: 1710001800,
};
const POST = {
  id: 'post1',
  projectId: 'p1',
  clipId: 'c1',
  platforms: ['youtube', 'tiktok'],
  successPlatforms: [],
  failedPlatforms: [],
  integrations: ['i1', 'i2'],
  title: 'The promise',
  description: null,
  tags: ['ai', 'video'],
  status: 'processing',
  scheduleType: 'immediate',
  scheduleDate: null,
  publishDate: null,
  urls: {},
  platformSettings: { youtube: { privacy: 'unlisted' } },
  createdAt: 1710000000,
  updatedAt: 1710000000,
};

function run({ action, props }: { action: { run: unknown }; props: Record<string, unknown> }) {
  return call({ fn: action.run, ctx: makeContext({ props }) });
}

function options({ prop, values }: { prop: unknown; values: Record<string, unknown> }) {
  const loader = typeof prop === 'object' && prop !== null && 'options' in prop ? prop.options : undefined;
  return call({ fn: loader, ctx: values });
}

describe('piece', () => {
  it('tags every action and trigger for the builder and for agents', () => {
    const actions = Object.values(reap.actions()).filter((action) => action.name !== 'custom_api_call');
    expect(actions.map((action) => action.name).sort()).toEqual([
      'add_captions',
      'create_clips',
      'dub_video',
      'find_projects',
      'get_clip',
      'get_plan_usage',
      'get_project_clips',
      'get_project_status',
      'publish_clip',
      'reframe_video',
      'schedule_clip',
      'transcribe_video',
      'upload_video',
    ]);
    for (const action of actions) {
      expect(action.audience, action.name).toBe('both');
      expect(action.classification, action.name).toBeDefined();
      expect(action.aiMetadata?.description.length, action.name).toBeGreaterThan(40);
    }
    expect(actions.filter((action) => action.classification === 'DESTRUCTIVE')).toEqual([]);
    expect(reap.actions()['custom_api_call']).toBeDefined();
    const triggers = Object.values(reap.triggers());
    expect(triggers.map((trigger) => trigger.name).sort()).toEqual(['new_clip', 'project_finished']);
    for (const trigger of triggers) {
      expect(trigger.classification, trigger.name).toBe('READ');
      expect(trigger.aiMetadata?.description?.length, trigger.name).toBeGreaterThan(40);
      expect(trigger.sampleData, trigger.name).toMatchObject({ id: expect.any(String), created_at: expect.stringMatching(/^2024-03-09T/) });
    }
  });
});

describe('auth', () => {
  it('checks the key with one read of the plan usage', async () => {
    const calls = stubApi({ 'GET /get-plan-usage': { plan: 'Studio (Monthly)' } });
    expect(await call({ fn: reapAuth.validate, ctx: { auth: API_KEY } })).toEqual({ valid: true });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://public.reap.video/api/v1/automation/get-plan-usage');
    expect(calls[0].headers['authorization']).toBe(`Bearer ${API_KEY}`);
  });

  it('says a free workspace needs a paid plan', async () => {
    stubApi({
      'GET /get-plan-usage': { status: 400, body: { detail: 'API needs a paid plan.', code: 'API_NEEDS_PAID_PLAN', message: 'Upgrade to use the API.' } },
    });
    expect(await call({ fn: reapAuth.validate, ctx: { auth: API_KEY } })).toEqual({
      valid: false,
      error: 'The Reap API needs a paid plan, and this workspace is on the free plan. Upgrade at reap.video/pricing, then try again.',
    });
  });
});

describe('errors from Reap', () => {
  it.each([
    [
      { status: 401, body: { detail: 'Invalid API Key.', code: 'INVALID_API_KEY', message: "This API key isn't valid. Check it, or make a new one in Settings." } },
      "Reap did not accept the API key. This API key isn't valid. Check it, or make a new one in Settings. Create a key in Reap under Settings > API Keys.",
    ],
    [{ status: 403, body: {} }, 'Reap did not allow this for this API key.'],
    [{ status: 404, body: { detail: 'Upload not found' } }, 'Reap refused the request: Upload not found'],
    [{ status: 404, body: 'gone' }, 'Reap could not find that. Check the project, clip or upload ID.'],
    [
      { status: 422, body: { detail: 'Invalid video format or duration. Video must be between 1 minute and 3 hours.' } },
      'Reap refused the request: Invalid video format or duration. Video must be between 1 minute and 3 hours.',
    ],
    [{ status: 429, body: { error: 'Rate limit exceeded: 10 per 1 minute' } }, 'Reap rate limit reached (Rate limit exceeded: 10 per 1 minute). Wait a minute and try again.'],
    [
      { status: 429, body: { detail: 'Maximum concurrent projects reached. Please wait for the current projects to complete.' } },
      'Reap refused the request: Maximum concurrent projects reached. Please wait for the current projects to complete.',
    ],
    [{ status: 400, body: { detail: 'dev words', code: 'CLIPS_WITH_PROMPT', message: 'Give either clips or a prompt, not both.' } }, 'Reap refused the request: Give either clips or a prompt, not both.'],
    [{ status: 500, body: 'oops' }, 'Reap answered with HTTP 500.'],
  ])('explains %j', async (reply, message) => {
    stubApi({ 'POST /create-clips': reply });
    const failure = run({ action: createClipsAction, props: { uploadId: 'u1' } });
    await expect(failure).rejects.toThrow(message);
    await expect(failure).rejects.not.toThrow(API_KEY);
  });
});

describe('upload_video', () => {
  it('asks for an upload link, sends the bytes there and returns the upload ID without the link', async () => {
    const calls = stubApi({
      'POST /get-upload-url': {
        uploadUrl: 'https://storage.example.com/studios/s1/api-uploads/talk.mp4?X-Amz-Signature=abc',
        id: 'u1',
        fileName: 'talk.mp4',
        fileType: 'video',
        fileSize: null,
        status: 'upload',
        createdAt: 1710345600,
      },
      'PUT /studios/s1/api-uploads/talk.mp4': { body: '' },
    });
    const result = await run({ action: uploadVideoAction, props: { file: { filename: 'talk.MP4', data: Buffer.from('12345') } } });
    expect(calls.map((item) => `${item.method} ${item.path}`)).toEqual(['POST /get-upload-url', 'PUT /studios/s1/api-uploads/talk.mp4']);
    expect(calls[0].body).toEqual({ filename: 'talk.MP4' });
    expect(calls[0].headers['authorization']).toBe(`Bearer ${API_KEY}`);
    expect(calls[1].query).toEqual({ 'X-Amz-Signature': 'abc' });
    expect(calls[1].headers['content-type']).toBe('video/mp4');
    expect(calls[1].headers['authorization']).toBeUndefined();
    expect(calls[1].body).toEqual({ bytes: 5 });
    expect(result).toEqual({ upload_id: 'u1', file_name: 'talk.mp4', file_type: 'video', status: 'upload', created_at: '2024-03-13T16:00:00.000Z' });
  });

  it.each(['notes.pdf', 'video', 'clip.mp4.exe'])('refuses %s before any request', async (filename) => {
    const calls = stubApi({});
    await expect(run({ action: uploadVideoAction, props: { file: { filename, data: Buffer.from('1') } } })).rejects.toThrow(
      `Reap accepts only .mp4 and .mov videos, and "${filename}" is neither.`
    );
    expect(calls).toHaveLength(0);
  });

  it('sends a .mov as QuickTime and explains a refused upload without the file in the message', async () => {
    const calls = stubApi({
      'POST /get-upload-url': { uploadUrl: 'https://storage.example.com/up/talk.mov', id: 'u2' },
      'PUT /up/talk.mov': { status: 403, body: 'SignatureDoesNotMatch' },
    });
    const failure = run({ action: uploadVideoAction, props: { file: { filename: 'talk.mov', data: Buffer.from('secret-bytes') } } });
    await expect(failure).rejects.toThrow("Reap's storage refused the video (HTTP 403). The upload link may have expired; run the step again.");
    await expect(failure).rejects.not.toThrow('secret-bytes');
    expect(calls[1].headers['content-type']).toBe('video/quicktime');
  });
});

describe('create_clips', () => {
  it('starts a project from a YouTube link, without captions, and returns it as flat fields', async () => {
    const calls = stubApi({ 'POST /create-clips': PROJECT });
    const result = await run({ action: createClipsAction, props: { sourceUrl: ' https://www.youtube.com/watch?v=abc ', uploadId: ' ' } });
    expect(calls[0].headers['authorization']).toBe(`Bearer ${API_KEY}`);
    expect(calls[0].headers['content-type']).toBe('application/json');
    expect(calls[0].body).toEqual({ sourceUrl: 'https://www.youtube.com/watch?v=abc', captionsPreset: null });
    expect(result).toMatchObject({
      id: 'p1',
      title: 'Keynote',
      status: 'processing',
      project_type: 'clipping',
      billed_duration: 30,
      topics: 'pricing, launch',
      clip_durations: '[[30,60]]',
      captions_preset: null,
      translation_languages: '',
      thumbnail: null,
      metadata_duration: 1800.5,
      metadata_width: 1920,
      urls_video_file: null,
      urls_transcription_srt: null,
      created_at: '2024-03-09T16:00:00.000Z',
      updated_at: '2024-03-09T16:01:00.000Z',
      is_finished: false,
      is_successful: false,
    });
    expect(result).not.toHaveProperty('metadata_codec');
  });

  it('sends every choice with the names Reap uses', async () => {
    const calls = stubApi({ 'POST /create-clips': PROJECT });
    await run({
      action: createClipsAction,
      props: {
        uploadId: 'u1',
        exportOrientation: 'portrait',
        exportResolution: 1080,
        captionsPreset: 'system_beasty',
        genre: 'gaming',
        clipDurations: ['0-30', '180-300'],
        topics: ['pricing', ' '],
        prompt: 'Three funny clips',
        language: 'en',
        translationLanguage: 'es',
        enableEmojis: true,
        enableHighlights: false,
        selectedStart: 60,
        selectedEnd: 600,
      },
    });
    expect(calls[0].body).toEqual({
      uploadId: 'u1',
      exportOrientation: 'portrait',
      exportResolution: 1080,
      captionsPreset: 'system_beasty',
      genre: 'gaming',
      clipDurations: [
        [0, 30],
        [180, 300],
      ],
      topics: ['pricing'],
      prompt: 'Three funny clips',
      language: 'en',
      translationLanguage: 'es',
      enableEmojis: true,
      enableHighlights: false,
      selectedStart: 60,
      selectedEnd: 600,
    });
  });

  it.each([
    [{ sourceUrl: 'https://youtu.be/abc', uploadId: 'u1' }, 'fill in either YouTube Link or Upload ID, not both'],
    [{}, 'fill in either YouTube Link or Upload ID, not both'],
    [{ uploadId: 'u1', prompt: 'x'.repeat(1001) }, 'Instructions is 1001 characters long, and Reap accepts at most 1000'],
  ])('refuses %j before calling Reap', async (props, message) => {
    const calls = stubApi({});
    await expect(run({ action: createClipsAction, props })).rejects.toThrow(message);
    expect(calls).toHaveLength(0);
  });
});

describe('other projects', () => {
  it('add_captions sends the style and the resolution, and leaves the style out for the default of Reap', async () => {
    const calls = stubApi({ 'POST /create-captions': { ...PROJECT, projectType: 'captions' } });
    await run({
      action: addCaptionsAction,
      props: { sourceUrl: 'https://example.com/v.mp4', captionsPreset: 'system_zen', resolution: 720, enableEmojis: true, transcriptionScript: 'roman', selectedEnd: 90 },
    });
    await run({ action: addCaptionsAction, props: { uploadId: 'u1' } });
    expect(calls[0].body).toEqual({
      sourceUrl: 'https://example.com/v.mp4',
      captionsPreset: 'system_zen',
      resolution: 720,
      enableEmojis: true,
      transcriptionScript: 'roman',
      selectedEnd: 90,
    });
    expect(calls[1].body).toEqual({ uploadId: 'u1' });
    await expect(run({ action: addCaptionsAction, props: {} })).rejects.toThrow('fill in either Video Link or Upload ID');
  });

  it('reframe_video sends the shape under the name orientation', async () => {
    const calls = stubApi({ 'POST /create-reframe': { ...PROJECT, projectType: 'reframe' } });
    const result = await run({
      action: reframeVideoAction,
      props: { uploadId: 'u1', orientation: 'square', genre: 'screenshare', exportResolution: 1440, selectedStart: 0, disableAutoSplit: true },
    });
    expect(calls[0].body).toEqual({ uploadId: 'u1', orientation: 'square', genre: 'screenshare', exportResolution: 1440, selectedStart: 0, disableAutoSplit: true });
    expect(result).toMatchObject({ id: 'p1', project_type: 'reframe' });
  });

  it('dub_video sends the upload and both languages', async () => {
    const calls = stubApi({ 'POST /create-dubbing': { ...PROJECT, projectType: 'dubbing', dubbingLanguage: 'es-MX' } });
    const result = await run({ action: dubVideoAction, props: { uploadId: 'u1', sourceLanguage: 'en-US', targetLanguage: 'es-MX' } });
    expect(calls[0].body).toEqual({ uploadId: 'u1', sourceLanguage: 'en-US', targetLanguage: 'es-MX' });
    expect(result).toMatchObject({ dubbing_language: 'es-MX' });
  });

  it('transcribe_video sends a link with the language options', async () => {
    const calls = stubApi({ 'POST /create-transcription': { ...PROJECT, projectType: 'transcription' } });
    await run({ action: transcribeVideoAction, props: { sourceUrl: 'https://youtu.be/abc', language: 'de', translationLanguage: 'en' } });
    expect(calls[0].body).toEqual({ sourceUrl: 'https://youtu.be/abc', language: 'de', translationLanguage: 'en' });
  });
});

describe('reading projects and clips', () => {
  it.each([
    ['completed', true, true],
    ['failed', true, false],
    ['cancelled', true, false],
    ['finalizing', false, false],
  ])('get_project_status reads %s as finished %s, successful %s', async (status, isFinished, isSuccessful) => {
    const calls = stubApi({ 'GET /get-project-status': { projectId: 'p1', projectType: 'clipping', source: 'Upload', status } });
    const result = await run({ action: getProjectStatusAction, props: { projectId: 'p1' } });
    expect(calls[0].query).toEqual({ projectId: 'p1' });
    expect(result).toEqual({ project_id: 'p1', project_type: 'clipping', source: 'Upload', status, is_finished: isFinished, is_successful: isSuccessful });
  });

  it('get_project_clips reads pages until the limit and gives every row the same keys', async () => {
    const calls = stubApi({
      'GET /get-project-clips': (request: ApiCall) => ({
        clips: request.query['page'] === '1' ? [CLIP, { id: 'c2', projectId: 'p1' }] : [{ id: 'c3' }, { id: 'c4' }],
        currentPage: Number(request.query['page']),
        totalPages: 3,
      }),
    });
    const result = await run({ action: getProjectClipsAction, props: { projectId: 'p1', limit: 3 } });
    expect(calls.map((item) => item.query)).toEqual([
      { projectId: 'p1', page: '1', pageSize: '3' },
      { projectId: 'p1', page: '2', pageSize: '3' },
    ]);
    const rows = Array.isArray(result) ? result : [];
    expect(rows.map((row) => row.id)).toEqual(['c1', 'c2', 'c3']);
    expect(rows[0]).toMatchObject({
      project_id: 'p1',
      title: 'The promise',
      clip_url: 'https://cdn.reap.video/clips/c1.mp4',
      duration: 30.6,
      segments: '[[10,40.6]]',
      virality_score: 8.7,
      metadata_height: 1920,
      created_at: '2024-03-09T16:30:00.000Z',
    });
    expect(Object.keys(rows[1])).toEqual(Object.keys(rows[0]));
    expect(rows[1]).toMatchObject({ title: null, clip_url: null, metadata_width: null });
  });

  it('get_clip asks for one clip of one project', async () => {
    const calls = stubApi({ 'GET /get-clip-details': CLIP });
    const result = await run({ action: getClipAction, props: { projectId: 'p1', clipId: 'c1' } });
    expect(calls[0].query).toEqual({ projectId: 'p1', clipId: 'c1' });
    expect(result).toMatchObject({ id: 'c1', status: 'completed', hook: null });
  });

  it('find_projects repeats the type and status filters and sends dates as Unix seconds', async () => {
    const calls = stubApi({ 'GET /get-all-projects': { projects: [{ ...PROJECT, status: 'completed' }], currentPage: 1, totalPages: 1, totalProjects: 1 } });
    const result = await run({
      action: findProjectsAction,
      props: {
        projectType: ['clipping', 'captions'],
        status: ['completed'],
        search: 'keynote',
        createdAfter: '2024-03-09T16:00:00Z',
        createdBefore: '2024-03-10T16:00:00.000Z',
        limit: 250,
      },
    });
    const sent = new URL(calls[0].url).searchParams;
    expect(calls).toHaveLength(1);
    expect(sent.getAll('projectType')).toEqual(['clipping', 'captions']);
    expect(sent.getAll('status')).toEqual(['completed']);
    expect(calls[0].query).toMatchObject({ search: 'keynote', createdAfter: '1710000000', createdBefore: '1710086400', page: '1', pageSize: '100' });
    expect(result).toMatchObject([{ id: 'p1', is_finished: true, is_successful: true }]);
  });

  it('find_projects sends no filter when none is set, and refuses a date it cannot read', async () => {
    const calls = stubApi({ 'GET /get-all-projects': { projects: [], totalPages: 0 } });
    expect(await run({ action: findProjectsAction, props: {} })).toEqual([]);
    expect(calls[0].query).toEqual({ page: '1', pageSize: '20' });
    await expect(run({ action: findProjectsAction, props: { createdAfter: 'next week' } })).rejects.toThrow('Created After is not a date Reap can read: "next week"');
    expect(calls).toHaveLength(1);
  });

  it('get_plan_usage flattens the credits, also when auto top-up was never set up', async () => {
    stubApi({
      'GET /get-plan-usage': {
        plan: 'Studio (Monthly)',
        mediaCredits: { total: 4000, used: 1240, remaining: 2760 },
        aiCredits: { total: 400, used: 35, remaining: 365 },
        maxConcurrentProjects: 10,
        projectRetentionDays: 90,
        resetsOn: 1785412800,
        autoTopUp: null,
      },
    });
    expect(await run({ action: getPlanUsageAction, props: {} })).toEqual({
      plan: 'Studio (Monthly)',
      max_concurrent_projects: 10,
      project_retention_days: 90,
      resets_on: '2026-07-30T12:00:00.000Z',
      media_credits_total: 4000,
      media_credits_used: 1240,
      media_credits_remaining: 2760,
      ai_credits_total: 400,
      ai_credits_used: 35,
      ai_credits_remaining: 365,
      auto_top_up_enabled: null,
      auto_top_up_active: null,
      auto_top_up_credits_per_top_up: null,
      auto_top_up_minimum_credits: null,
      auto_top_up_monthly_limit: null,
      auto_top_up_used_this_month: null,
      auto_top_up_turned_off_reason: null,
    });
  });
});

describe('posting clips', () => {
  it('publish_clip posts to the chosen accounts and returns the post as flat fields', async () => {
    const calls = stubApi({ 'POST /publish-clip': POST });
    const result = await run({
      action: publishClipAction,
      props: {
        projectId: 'p1',
        clipId: 'c1',
        integrations: ['i1', 'i2'],
        title: 'The promise',
        description: ' ',
        tags: ['ai', 'video'],
        platformSettings: { youtube: { privacy: 'unlisted' } },
      },
    });
    expect(calls[0].body).toEqual({
      projectId: 'p1',
      clipId: 'c1',
      integrations: ['i1', 'i2'],
      title: 'The promise',
      tags: ['ai', 'video'],
      platformSettings: { youtube: { privacy: 'unlisted' } },
    });
    expect(result).toMatchObject({
      id: 'post1',
      clip_id: 'c1',
      status: 'processing',
      platforms: 'youtube, tiktok',
      integrations: 'i1, i2',
      tags: 'ai, video',
      schedule_type: 'immediate',
      schedule_date: null,
      urls: '{}',
      platform_settings: '{"youtube":{"privacy":"unlisted"}}',
    });
  });

  it('publish_clip passes on why an account cannot post now, and refuses a post to no account', async () => {
    const calls = stubApi({
      'POST /publish-clip': {
        status: 429,
        body: { detail: 'limit', code: 'ACCOUNT_LIMIT', message: 'YouTube limits how many videos an account can post in a day. Try again from Dec 1, 10:12 UTC.', accounts: [] },
      },
    });
    await expect(run({ action: publishClipAction, props: { projectId: 'p1', clipId: 'c1', integrations: 'i1' } })).rejects.toThrow(
      'Reap refused the request: YouTube limits how many videos an account can post in a day. Try again from Dec 1, 10:12 UTC.'
    );
    expect(calls[0].body).toEqual({ projectId: 'p1', clipId: 'c1', integrations: ['i1'] });
    await expect(run({ action: publishClipAction, props: { projectId: 'p1', clipId: 'c1', integrations: [] } })).rejects.toThrow('Choose at least one social account');
    expect(calls).toHaveLength(1);
  });

  it('schedule_clip sends one clip with the time as Unix seconds', async () => {
    const calls = stubApi({ 'POST /schedule-clips': { posts: [{ ...POST, status: 'scheduled', scheduleType: 'scheduled', scheduleDate: 1798794000 }], failed: [] } });
    const result = await run({
      action: scheduleClipAction,
      props: {
        projectId: 'p1',
        clipId: 'c1',
        integrations: ['i1'],
        scheduleDate: '2027-01-01T09:00:00.000Z',
        title: 'Part 1',
        tags: ['ai'],
        platformSettings: { tiktok: { privacy: 'public' } },
      },
    });
    expect(calls[0].body).toEqual({
      clips: [{ projectId: 'p1', clipId: 'c1', title: 'Part 1', tags: ['ai'] }],
      integrations: ['i1'],
      scheduleDate: 1798794000,
      platformSettings: { tiktok: { privacy: 'public' } },
    });
    expect(result).toMatchObject({ id: 'post1', status: 'scheduled', schedule_date: '2027-01-01T09:00:00.000Z' });
  });

  it('schedule_clip fails with the reason when Reap schedules nothing', async () => {
    stubApi({ 'POST /schedule-clips': { posts: [], failed: [{ clipId: 'c1', index: 0, error: 'Clip is not completed', availableAt: null }] } });
    const props = { projectId: 'p1', clipId: 'c1', integrations: ['i1'], scheduleDate: '2027-01-01T09:00:00Z' };
    await expect(run({ action: scheduleClipAction, props })).rejects.toThrow('Reap did not schedule the clip. Clip is not completed');
    stubApi({ 'POST /schedule-clips': { posts: [], failed: [{ clipId: 'c1', index: 0, error: 'The account reached its daily limit.', availableAt: '2027-01-02T10:12:00Z' }] } });
    await expect(run({ action: scheduleClipAction, props })).rejects.toThrow(
      'Reap did not schedule the clip. The account reached its daily limit. Its accounts can post it from 2027-01-02T10:12:00Z.'
    );
    await expect(run({ action: scheduleClipAction, props: { ...props, scheduleDate: 'soon' } })).rejects.toThrow('Post At is not a date Reap can read: "soon"');
  });
});

describe('dropdowns', () => {
  const auth = { secret_text: API_KEY };

  it('ask for a connection first, without calling Reap', async () => {
    const calls = stubApi({});
    expect(await options({ prop: createClipsAction.props.captionsPreset, values: {} })).toEqual({
      options: [],
      disabled: true,
      placeholder: 'Please connect your Reap account first',
    });
    expect(calls).toHaveLength(0);
  });

  it('list caption styles, languages and projects by name', async () => {
    const calls = stubApi({
      'GET /get-all-presets': { presets: [{ id: 'custom_brand', name: 'Brand Style', source: 'user' }, { id: 'system_beasty', name: 'Beasty', source: 'system' }] },
      'GET /get-translation-languages': { sourceLanguages: [{ code: 'de', name: 'Deutsch' }], targetLanguages: [{ code: 'en', name: 'English', displayName: null }] },
      'GET /get-dubbing-languages': { sourceLanguages: [{ code: 'en-US', name: 'English (United States)' }], targetLanguages: [{ code: 'es-MX', name: 'Spanish', displayName: 'Spanish (Mexico)' }] },
      'GET /get-all-projects': { projects: [{ id: 'p1', title: 'Keynote', projectType: 'clipping', status: 'completed' }, { id: 'p2' }] },
    });
    expect(await options({ prop: createClipsAction.props.captionsPreset, values: { auth } })).toEqual({
      options: [
        { label: 'Brand Style', value: 'custom_brand' },
        { label: 'Beasty', value: 'system_beasty' },
      ],
      disabled: false,
    });
    expect(calls[0].query).toEqual({ pageSize: '100' });
    expect(await options({ prop: createClipsAction.props.language, values: { auth } })).toMatchObject({ options: [{ label: 'Deutsch (de)', value: 'de' }] });
    expect(await options({ prop: createClipsAction.props.translationLanguage, values: { auth } })).toMatchObject({ options: [{ label: 'English (en)', value: 'en' }] });
    expect(await options({ prop: dubVideoAction.props.sourceLanguage, values: { auth } })).toMatchObject({
      options: [{ label: 'English (United States) (en-US)', value: 'en-US' }],
    });
    expect(await options({ prop: dubVideoAction.props.targetLanguage, values: { auth } })).toMatchObject({ options: [{ label: 'Spanish (Mexico) (es-MX)', value: 'es-MX' }] });
    expect(await options({ prop: getClipAction.props.projectId, values: { auth } })).toMatchObject({
      options: [
        { label: 'Keynote (clipping, completed)', value: 'p1' },
        { label: 'Untitled', value: 'p2' },
      ],
    });
  });

  it('list the clips of the chosen project, and wait for a project', async () => {
    const calls = stubApi({ 'GET /get-project-clips': { clips: [CLIP, { id: 'c2' }] } });
    expect(await options({ prop: getClipAction.props.clipId, values: { auth } })).toEqual({ options: [], disabled: true, placeholder: 'Please select a project first' });
    expect(calls).toHaveLength(0);
    expect(await options({ prop: getClipAction.props.clipId, values: { auth, projectId: 'p1' } })).toMatchObject({
      options: [
        { label: 'The promise (31s)', value: 'c1' },
        { label: 'Untitled clip', value: 'c2' },
      ],
    });
    expect(calls[0].query).toEqual({ projectId: 'p1', pageSize: '100' });
  });

  it('list connected social accounts, and say what to do when there is none', async () => {
    stubApi({ 'GET /get-integrations': { integrations: [{ id: 'i1', platform: 'youtube', isActive: true, username: '@acme', name: 'Acme Channel' }, { id: 'i2', platform: 'x', username: '@acme', name: null }] } });
    expect(await options({ prop: publishClipAction.props.integrations, values: { auth } })).toMatchObject({
      options: [
        { label: 'Acme Channel · youtube', value: 'i1' },
        { label: '@acme · x', value: 'i2' },
      ],
    });
    stubApi({ 'GET /get-integrations': { integrations: [] } });
    expect(await options({ prop: publishClipAction.props.integrations, values: { auth } })).toEqual({
      options: [],
      disabled: false,
      placeholder: 'Connect a social account in Reap first.',
    });
  });

  it('show the reason when Reap refuses', async () => {
    stubApi({ 'GET /get-project-clips': { status: 404, body: { detail: 'Project not found or no clips available' } } });
    expect(await options({ prop: getClipAction.props.clipId, values: { auth, projectId: 'p9' } })).toEqual({
      options: [],
      disabled: true,
      placeholder: 'Reap refused the request: Project not found or no clips available',
    });
  });
});

describe('triggers', () => {
  const projectFinished = reapTriggers.find((item) => item.name === 'project_finished');
  const newClip = reapTriggers.find((item) => item.name === 'new_clip');
  const LAST_POLL = 1710000000000;
  const done = { ...PROJECT, id: 'p2', status: 'completed', updatedAt: 1710000300 };
  const failed = { ...PROJECT, id: 'p3', status: 'failed', projectType: 'captions', updatedAt: 1710000200 };
  const old = { ...PROJECT, id: 'p0', status: 'completed', updatedAt: 1709990000 };

  function polled() {
    const store = makeStore();
    store.data.set('lastPoll', LAST_POLL);
    return store;
  }

  function fire({ trigger, store, props = {} }: { trigger: unknown; store: ReturnType<typeof makeStore>; props?: Record<string, unknown> }) {
    const hook = typeof trigger === 'object' && trigger !== null && 'run' in trigger ? trigger.run : undefined;
    return call({ fn: hook, ctx: makeContext({ props, extra: { store } }) });
  }

  it('start from now when enabled, without calling Reap', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-08T10:00:00.000Z') });
    const calls = stubApi({});
    for (const trigger of reapTriggers) {
      const store = makeStore();
      await call({ fn: trigger.onEnable, ctx: makeContext({ extra: { store } }) });
      expect(store.data.get('lastPoll')).toBe(Date.parse('2026-12-08T10:00:00.000Z'));
      await call({ fn: trigger.onDisable, ctx: makeContext({ extra: { store } }) });
    }
    expect(calls).toHaveLength(0);
  });

  it('project_finished fires once for a project completed since the last poll', async () => {
    const calls = stubApi({ 'GET /get-all-projects': { projects: [done, failed, PROJECT, old], totalPages: 1 } });
    const store = polled();
    const first = await fire({ trigger: projectFinished, store });
    expect(calls[0].query).toEqual({ sortBy: 'updatedAt', sortOrder: 'desc', page: '1', pageSize: '100' });
    expect(calls[0].headers['authorization']).toBe(`Bearer ${API_KEY}`);
    expect(first).toMatchObject([{ id: 'p2', status: 'completed', is_successful: true, updated_at: '2024-03-09T16:05:00.000Z' }]);
    expect(store.data.get('lastPoll')).toBe(1710000300000);
    expect(await fire({ trigger: projectFinished, store })).toEqual([]);
  });

  it('project_finished stays quiet when a project that already fired changes again', async () => {
    stubApi({ 'GET /get-all-projects': { projects: [done], totalPages: 1 } });
    const store = polled();
    expect(await fire({ trigger: projectFinished, store })).toHaveLength(1);
    stubApi({ 'GET /get-all-projects': { projects: [{ ...done, title: 'Renamed', updatedAt: 1710009999 }], totalPages: 1 } });
    expect(await fire({ trigger: projectFinished, store })).toEqual([]);
    expect(store.data.get('reap_fired_projects')).toEqual(['p2']);
  });

  it('project_finished also fires for failed projects of one type when asked', async () => {
    const calls = stubApi({ 'GET /get-all-projects': { projects: [done, failed, PROJECT], totalPages: 1 } });
    const result = await fire({ trigger: projectFinished, store: polled(), props: { projectType: 'captions', includeFailed: true } });
    expect(calls[0].query).toMatchObject({ projectType: 'captions' });
    expect(result).toMatchObject([
      { id: 'p2', is_finished: true, is_successful: true },
      { id: 'p3', is_finished: true, is_successful: false },
    ]);
  });

  it('project_finished reads timestamps in milliseconds too, and its test shows recent finished projects', async () => {
    stubApi({ 'GET /get-all-projects': { projects: [{ ...done, updatedAt: 1710000300000 }, old], totalPages: 1 } });
    expect(await fire({ trigger: projectFinished, store: polled() })).toMatchObject([{ id: 'p2', updated_at: '2024-03-09T16:05:00.000Z' }]);
    expect(await call({ fn: projectFinished?.test, ctx: makeContext({}) })).toMatchObject([{ id: 'p2' }, { id: 'p0' }]);
  });

  it('new_clip fires once per clip, with one clips request per newly finished project', async () => {
    const calls = stubApi({
      'GET /get-all-projects': { projects: [done, old], totalPages: 1 },
      'GET /get-project-clips': { clips: [CLIP, { ...CLIP, id: 'c2', title: 'Second' }], totalPages: 1 },
    });
    const store = polled();
    const result = await fire({ trigger: newClip, store });
    expect(calls.map((item) => `${item.path} ${item.query['projectId'] ?? item.query['projectType']}`)).toEqual(['/get-all-projects clipping', '/get-project-clips p2']);
    expect(calls[1].query).toEqual({ projectId: 'p2', page: '1', pageSize: '100' });
    expect(result).toMatchObject([
      { id: 'c1', title: 'The promise', clip_url: 'https://cdn.reap.video/clips/c1.mp4', project_title: 'Keynote' },
      { id: 'c2', title: 'Second', project_title: 'Keynote' },
    ]);
    expect(await fire({ trigger: newClip, store })).toEqual([]);
    expect(calls).toHaveLength(3);
  });

  it('new_clip treats a finished project without clips as nothing new, and keeps other failures for the next poll', async () => {
    stubApi({
      'GET /get-all-projects': { projects: [done], totalPages: 1 },
      'GET /get-project-clips': { status: 404, body: { detail: 'Project not found or no clips available' } },
    });
    const store = polled();
    expect(await fire({ trigger: newClip, store })).toEqual([]);
    const retried = polled();
    stubApi({ 'GET /get-all-projects': { projects: [done], totalPages: 1 }, 'GET /get-project-clips': { status: 429, body: { error: 'Rate limit exceeded: 60 per 1 minute' } } });
    await expect(fire({ trigger: newClip, store: retried })).rejects.toThrow('Reap rate limit reached');
    expect(retried.data.get('lastPoll')).toBe(LAST_POLL);
  });

  it('new_clip test shows the clips of the newest finished clipping project', async () => {
    const calls = stubApi({
      'GET /get-all-projects': { projects: [PROJECT, done, old], totalPages: 1 },
      'GET /get-project-clips': { clips: [CLIP], totalPages: 1 },
    });
    expect(await call({ fn: newClip?.test, ctx: makeContext({}) })).toMatchObject([{ id: 'c1', project_title: 'Keynote' }]);
    expect(calls).toHaveLength(2);
    expect(calls[1].query).toMatchObject({ projectId: 'p2' });
  });
});
