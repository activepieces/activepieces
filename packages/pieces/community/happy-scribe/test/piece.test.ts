import { createHmac } from 'crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { happyScribe } from '../src';
import { confirmOrderAction } from '../src/lib/actions/confirm-order';
import { createOrderAction } from '../src/lib/actions/create-order';
import { createTranscriptionAction } from '../src/lib/actions/create-transcription';
import { createTranslationOrderAction } from '../src/lib/actions/create-translation-order';
import { deleteTranscriptionAction } from '../src/lib/actions/delete-transcription';
import { exportTranscriptionAction } from '../src/lib/actions/export-transcription';
import { findTranscriptionsAction } from '../src/lib/actions/find-transcriptions';
import { getExportAction } from '../src/lib/actions/get-export';
import { getMeetingAction } from '../src/lib/actions/get-meeting';
import { getMeetingSummaryAction } from '../src/lib/actions/get-meeting-summary';
import { getOrderAction } from '../src/lib/actions/get-order';
import { getTranscriptionAction } from '../src/lib/actions/get-transcription';
import { getTranslationTaskAction } from '../src/lib/actions/get-translation-task';
import { sendNotetakerToMeetingAction } from '../src/lib/actions/send-notetaker-to-meeting';
import { translateTranscriptionAction } from '../src/lib/actions/translate-transcription';
import { updateTranscriptionAction } from '../src/lib/actions/update-transcription';
import { uploadFileAction } from '../src/lib/actions/upload-file';
import { happyScribeAuth } from '../src/lib/auth';
import { happyScribeMeetingTriggers } from '../src/lib/triggers/meeting-events';
import { newTranscriptionTrigger } from '../src/lib/triggers/new-transcription';
import { transcriptionCompletedTrigger } from '../src/lib/triggers/transcription-completed';
import { API_KEY, call, makeContext, makeFiles, makeStore, requests, stubApi } from './helpers';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const ONE_ORGANIZATION = { organizations: [{ id: 'wks_one', name: 'Acme Corp', role: 'owner' }] };

const TRANSCRIPTION = {
  id: 'tr1',
  name: 'interview1.mov',
  folder: { id: 521, name: 'Marketing interviews' },
  created_at: '2026-07-20T14:31:29.799+00:00',
  updated_at: '2026-07-20T14:33:38.495+00:00',
  sharing_enabled: false,
  share_code: null,
  public_url: null,
  state: 'automatic_done',
  audio_length_in_seconds: 42,
  language: 'en-GB',
  soundwave_url: 'https://media.example.com/wave.dat',
  audio_url: 'https://media.example.com/audio.mp3',
  tags: ['To do', 'req_1234'],
  origin: 'upload',
  recording_platform: null,
  is_subtitle: false,
  capture_warning: null,
  meeting: null,
  people: [],
  companies: [],
  _links: { self: { editorUrl: 'https://www.happyscribe.com/api/v1/transcriptions/tr1' } },
};

const TRANSCRIPTION_ROW = {
  id: 'tr1',
  name: 'interview1.mov',
  state: 'automatic_done',
  language: 'en-GB',
  is_subtitle: false,
  created_at: '2026-07-20T14:31:29.799+00:00',
  updated_at: '2026-07-20T14:33:38.495+00:00',
  folder_id: 521,
  folder_name: 'Marketing interviews',
  tags: 'To do, req_1234',
  audio_length_in_seconds: 42,
  cost_in_cents: null,
  refunded: null,
  sharing_enabled: false,
  public_url: null,
  failure_reason: null,
  failure_message: null,
  delivery_estimated_at: null,
  audio_url: 'https://media.example.com/audio.mp3',
  video_url: null,
  soundwave_url: 'https://media.example.com/wave.dat',
  editor_url: 'https://www.happyscribe.com/api/v1/transcriptions/tr1',
  download_url: null,
  origin: 'upload',
  recording_platform: null,
  speaker_names: '',
  meeting_title: null,
  meeting_url: null,
  meeting_platform: null,
  meeting_start_time: null,
  meeting_end_time: null,
  meeting_organizer_name: null,
  meeting_organizer_email: null,
  meeting_participant_names: '',
  meeting_participant_emails: '',
  meeting_summary_url: null,
};

const ORDER = {
  id: 'ord1',
  folder_id: 1,
  state: 'incomplete',
  operations: [{ name: 'transcription_translation', type: 'auto', language: 'en-US', target_language: 'es', glossary_ids: [] }],
  details: {
    items: [{ input_id: 258, filename: 'TED+Talk', cents: 3 }],
    pricing_unit_name: 'minutes',
    pricing_unit_total_count: 0.12,
    total_cents: 3,
    total_credits: 0.12,
    currency: 'usd',
    currency_symbol: '$',
    addons_total_cents: {},
    minimum_charge: 50,
  },
  addons: [{ name: 'rush' }],
  inputs: [{ transcription_id: 'tr1' }],
  canBeSubmitted: true,
  outputsIds: ['tr2'],
  transcriptions: [{ id: 123, uuid: 'tr2', name: 'TED Talk', state: 'automatic_transcribing', language: 'en', estimated_at: '2025-11-25T14:40:00+01:00' }],
  ingestions: [{ id: 41, name: 'https://example.com/a.mp3', state: 'transferring' }],
};

const ORDER_ROW = {
  id: 'ord1',
  state: 'incomplete',
  folder_id: 1,
  can_be_submitted: true,
  failure_reason: null,
  total_cents: 3,
  total_credits: 0.12,
  currency: 'usd',
  currency_symbol: '$',
  minimum_charge: 50,
  pricing_unit_name: 'minutes',
  pricing_unit_total_count: 0.12,
  operations: 'transcription_translation / auto / en-US to es',
  addons: 'rush',
  source_transcription_ids: 'tr1',
  transcription_id: 'tr2',
  transcription_ids: 'tr2',
  transcription_states: 'automatic_transcribing',
  estimated_at: '2025-11-25T14:40:00+01:00',
  ingestion_states: 'transferring',
  ingestion_failure_messages: '',
};

const MEETING = {
  id: 'mtg_1',
  object: 'meeting',
  meeting_url: 'https://zoom.us/j/123456789',
  join_at: '2026-07-20T14:00:00Z',
  status: 'queued',
  language: 'en',
  participants: [
    { email: 'carmen@example.com', name: 'Carmen' },
    { email: 'bob@example.com', name: null },
  ],
  metadata: { partner_meeting_id: 'meeting-123', deal: { stage: 'won' } },
  settings: { bot_name: 'Acme Notetaker', silence_detection: true, glossaries: [], destination_folder_id: null, access_level: 'private' },
  transcription_id: null,
  transcript: null,
  summary: null,
  people: [],
  companies: [],
};

const SIGNED_URL = 'https://happy-scribe-uploads.s3.eu-west-1.amazonaws.com/uploads/my_media.mp3';

describe('piece', () => {
  it('tags every action and trigger for the builder and for agents', () => {
    const actions = Object.values(happyScribe.actions()).filter((action) => action.name !== 'custom_api_call');
    expect(actions.map((action) => action.name).sort()).toEqual([
      'confirm_order',
      'create_order',
      'create_transcription',
      'create_translation_order',
      'delete_transcription',
      'export_transcription',
      'find_transcriptions',
      'get_export',
      'get_meeting',
      'get_meeting_summary',
      'get_order',
      'get_transcription',
      'get_translation_task',
      'send_notetaker_to_meeting',
      'translate_transcription',
      'update_transcription',
      'upload_file',
    ]);
    for (const action of actions) {
      expect(action.audience, action.name).toBe('both');
      expect(action.classification, action.name).toBeDefined();
      expect(action.aiMetadata?.description?.length, action.name).toBeGreaterThan(40);
      expect(typeof action.aiMetadata?.idempotent, action.name).toBe('boolean');
    }
    expect(deleteTranscriptionAction.classification).toBe('DESTRUCTIVE');
    expect(Object.keys(happyScribe.actions())).toContain('custom_api_call');
    const triggers = Object.values(happyScribe.triggers());
    expect(triggers.map((trigger) => trigger.name).sort()).toEqual([
      'meeting_cancelled',
      'meeting_failed',
      'meeting_recording_completed',
      'meeting_recording_started',
      'meeting_summary_ready',
      'meeting_transcript_ready',
      'new_transcription',
      'transcription_completed',
    ]);
    for (const trigger of triggers) {
      expect(trigger.classification, trigger.name).toBe('READ');
      expect(trigger.aiMetadata?.description?.length, trigger.name).toBeGreaterThan(40);
      expect(trigger.sampleData, trigger.name).toBeDefined();
    }
  });

  it('never confirms or orders human work by default', () => {
    expect(createOrderAction.props.confirm.defaultValue).toBe(false);
    expect(createTranslationOrderAction.props.confirm.defaultValue).toBe(false);
    expect(createOrderAction.props.service.defaultValue).toBe('auto');
    expect(createTranscriptionAction.props.service.defaultValue).toBe('auto');
  });
});

describe('connection', () => {
  it('checks the key by listing organizations with it as a bearer token', async () => {
    const calls = stubApi({ 'GET /organizations': ONE_ORGANIZATION });
    expect(await call({ fn: happyScribeAuth.validate, ctx: { auth: API_KEY } })).toEqual({ valid: true });
    expect(requests(calls)).toEqual(['GET /organizations']);
    expect(calls[0].headers['authorization']).toBe(`Bearer ${API_KEY}`);
  });

  it('says so when HappyScribe rejects the key', async () => {
    stubApi({ 'GET /organizations': { status: 401, body: { error: 'Invalid API key', status: 401 } } });
    expect(await call({ fn: happyScribeAuth.validate, ctx: { auth: API_KEY } })).toEqual({
      valid: false,
      error: expect.stringContaining('HappyScribe did not accept the API key'),
    });
  });
});

describe('errors from HappyScribe', () => {
  it.each([
    [{ status: 401, body: { error: 'Invalid API key', status: 401 } }, 'Copy the key again from the Account page in HappyScribe and paste all of it. HappyScribe said: Invalid API key'],
    [{ status: 401, body: { error: 'Unauthorized', status: 401 } }, 'HappyScribe refused access to that. It may have been deleted'],
    [{ status: 403, body: { errors: [{ code: 'forbidden', message: 'Admins only' }] } }, 'HappyScribe refused this: it is open to administrators of the organization only. HappyScribe said: Admins only'],
    [{ status: 404, body: { errors: [{ code: 'not_found', message: 'Not found' }] } }, 'HappyScribe could not find that. Check the ID'],
    [{ status: 404, body: { errors: [{ code: 'not_found', message: 'Workspace not found' }] } }, 'HappyScribe could not find that: Workspace not found'],
    [
      { status: 409, body: { errors: [{ message: 'Cannot delete a transcription in state aligning' }] } },
      'HappyScribe cannot do this in the current state of the item. HappyScribe said: Cannot delete a transcription in state aligning',
    ],
    [{ status: 422, body: { errors: ['Meeting url must be a valid URL', 'Language is not supported'] } }, 'HappyScribe refused the request: Meeting url must be a valid URL; Language is not supported'],
    [{ status: 400, body: { error: 'Order already submitted' } }, 'HappyScribe refused the request: Order already submitted'],
    [{ status: 429, body: { retry_in_seconds: 42 } }, 'HappyScribe rate limit reached (200 requests an hour by default). Try again in 42 seconds.'],
    [{ status: 429, body: {} }, 'Try again in a few minutes.'],
    [{ status: 500, body: 'oops' }, 'HappyScribe answered with HTTP 500.'],
  ])('explains %j', async (reply, message) => {
    stubApi({ 'GET /transcriptions/tr1': reply });
    const failure = call({ fn: getTranscriptionAction.run, ctx: makeContext({ props: { transcriptionId: 'tr1' } }) });
    await expect(failure).rejects.toThrow(message);
    await expect(failure).rejects.not.toThrow(API_KEY);
  });
});

describe('upload_file', () => {
  it('asks for a signed link, sends the bytes there without the key, and returns the link', async () => {
    const calls = stubApi({ 'GET /uploads/new': { signedUrl: `${SIGNED_URL}?X-Amz-Signature=abc` }, [`PUT ${SIGNED_URL}`]: '' });
    const result = await call({
      fn: uploadFileAction.run,
      ctx: makeContext({ props: { file: { filename: 'my_media', data: Buffer.from('12345'), extension: 'mp3' } } }),
    });
    expect(requests(calls)).toEqual(['GET /uploads/new', `PUT ${SIGNED_URL}`]);
    expect(calls[0].query).toEqual({ filename: 'my_media.mp3' });
    expect(calls[0].headers['authorization']).toBe(`Bearer ${API_KEY}`);
    expect(calls[1].query).toEqual({ 'X-Amz-Signature': 'abc' });
    expect(calls[1].headers['authorization']).toBeUndefined();
    expect(calls[1].headers['content-type']).toBe('application/octet-stream');
    expect(calls[1].body).toEqual({ bytes: 5 });
    expect(result).toEqual({ media_url: `${SIGNED_URL}?X-Amz-Signature=abc`, filename: 'my_media.mp3', size_bytes: 5 });
  });

  it('refuses an empty file, and explains a refused storage upload without leaking the link', async () => {
    const none = stubApi({});
    await expect(call({ fn: uploadFileAction.run, ctx: makeContext({ props: { file: { filename: 'a.mp3', data: Buffer.alloc(0) } } }) })).rejects.toThrow(
      'The file is empty'
    );
    expect(none).toHaveLength(0);
    stubApi({
      'GET /uploads/new': { signedUrl: `${SIGNED_URL}?X-Amz-Signature=abc` },
      [`PUT ${SIGNED_URL}`]: { status: 403, body: '<Error><Code>SignatureDoesNotMatch</Code></Error>' },
    });
    const failure = call({ fn: uploadFileAction.run, ctx: makeContext({ props: { file: { filename: 'a.mp3', data: Buffer.from('1') } } }) });
    await expect(failure).rejects.toThrow("The file could not be sent to HappyScribe's storage (HTTP 403).");
    await expect(failure).rejects.not.toThrow('X-Amz-Signature');
  });
});

describe('transcriptions', () => {
  it('create_transcription uses the only organization of the key and sends the documented fields', async () => {
    const calls = stubApi({ 'GET /organizations': ONE_ORGANIZATION, 'POST /transcriptions': { ...TRANSCRIPTION, state: 'ingesting' } });
    const result = await call({
      fn: createTranscriptionAction.run,
      ctx: makeContext({
        props: {
          name: ' My Interview ',
          language: 'en-GB',
          mediaUrl: ' https://example.com/my_media.mp3 ',
          isSubtitle: false,
          service: 'auto',
          folderId: '521',
          tags: ['To do', ' '],
          sharingEnabled: false,
        },
      }),
    });
    expect(requests(calls)).toEqual(['GET /organizations', 'POST /transcriptions']);
    expect(calls[1].body).toEqual({
      transcription: {
        name: 'My Interview',
        language: 'en-GB',
        tmp_url: 'https://example.com/my_media.mp3',
        organization_id: 'wks_one',
        is_subtitle: false,
        service: 'auto',
        folder_id: '521',
        tags: ['To do'],
      },
    });
    expect(result).toEqual({ ...TRANSCRIPTION_ROW, state: 'ingesting' });
  });

  it('create_transcription keeps a chosen organization as text and asks for one when the key has several', async () => {
    const calls = stubApi({ 'POST /transcriptions': TRANSCRIPTION });
    await call({
      fn: createTranscriptionAction.run,
      ctx: makeContext({ props: { name: 'A', language: 'en-US', mediaUrl: 'https://example.com/a.mp3', organizationId: '4130', isSubtitle: true } }),
    });
    expect(requests(calls)).toEqual(['POST /transcriptions']);
    expect(calls[0].body).toMatchObject({ transcription: { organization_id: '4130', is_subtitle: true } });

    stubApi({ 'GET /organizations': { organizations: [{ id: 'wks_one' }, { id: 'wks_two' }] } });
    await expect(
      call({ fn: createTranscriptionAction.run, ctx: makeContext({ props: { name: 'A', language: 'en-US', mediaUrl: 'https://example.com/a.mp3' } }) })
    ).rejects.toThrow('This HappyScribe API key belongs to 2 organizations. Choose one in the Organization field.');
  });

  it('create_transcription asks for the text document before ordering an alignment', async () => {
    const calls = stubApi({});
    await expect(
      call({
        fn: createTranscriptionAction.run,
        ctx: makeContext({ props: { name: 'A', language: 'en-US', mediaUrl: 'https://example.com/a.mp3', service: 'alignment' } }),
      })
    ).rejects.toThrow('The Alignment service needs a Text Document URL');
    expect(calls).toHaveLength(0);
  });

  it('get_transcription returns the same flat row for the live and the documented field names', async () => {
    const calls = stubApi({
      'GET /transcriptions/tr1': [
        TRANSCRIPTION,
        {
          id: 'tr1',
          name: 'Q4 sync',
          createdAt: '2026-01-15T09:00:23+00:00',
          updatedAt: '2026-01-15T10:14:11+00:00',
          state: 'automatic_done',
          language: 'en-US',
          audioLengthInSeconds: 2715,
          costInCents: 100,
          refunded: false,
          sharingEnabled: true,
          publicUrl: 'https://www.happyscribe.com/transcriptions/tr1/edit',
          tags: [],
          speakers: [{ label: 'Speaker 1', name: 'Alice' }, { label: 'Speaker 2', name: null }],
          meeting: {
            title: 'Q4 sync with Acme',
            url: 'https://zoom.us/j/123456789',
            platform: 'zoom',
            startTime: '2026-01-15T09:00:00+00:00',
            endTime: '2026-01-15T09:45:00+00:00',
            organizer: { email: 'alice@acme.com', name: 'Alice' },
            participants: [
              { email: 'alice@acme.com', name: 'Alice' },
              { email: 'bob@acme.com', name: 'Bob' },
            ],
            summaryUrl: 'https://www.happyscribe.com/api/v1/transcriptions/tr1/summary',
          },
          _links: { self: { downloadUrl: 'https://media.example.com/tr1.json', editorUrl: 'https://www.happyscribe.com/api/v1/transcriptions/tr1' } },
        },
      ],
    });
    expect(await call({ fn: getTranscriptionAction.run, ctx: makeContext({ props: { organizationId: 'wks_one', transcriptionId: ' tr1 ' } }) })).toEqual(
      TRANSCRIPTION_ROW
    );
    expect(calls[0].query).toEqual({});
    const documented = await call({ fn: getTranscriptionAction.run, ctx: makeContext({ props: { transcriptionId: 'tr1' } }) });
    expect(Object.keys(documented ?? {})).toEqual(Object.keys(TRANSCRIPTION_ROW));
    expect(documented).toMatchObject({
      created_at: '2026-01-15T09:00:23+00:00',
      audio_length_in_seconds: 2715,
      cost_in_cents: 100,
      sharing_enabled: true,
      public_url: 'https://www.happyscribe.com/transcriptions/tr1/edit',
      download_url: 'https://media.example.com/tr1.json',
      speaker_names: 'Alice, Speaker 2',
      meeting_title: 'Q4 sync with Acme',
      meeting_start_time: '2026-01-15T09:00:00+00:00',
      meeting_organizer_email: 'alice@acme.com',
      meeting_participant_names: 'Alice, Bob',
      meeting_participant_emails: 'alice@acme.com, bob@acme.com',
      meeting_summary_url: 'https://www.happyscribe.com/api/v1/transcriptions/tr1/summary',
    });
  });

  it('find_transcriptions sends the filters and follows the next link until it has as many as asked for', async () => {
    const page = ({ count, next }: { count: number; next?: string }) => ({
      results: Array.from({ length: count }, (_, index) => ({ ...TRANSCRIPTION, id: `tr${index}` })),
      _links: next === undefined ? {} : { next: { url: next } },
    });
    const calls = stubApi({
      'GET /transcriptions': [
        page({ count: 100, next: 'https://www.happyscribe.com/api/v1/transcriptions?organization_id=4130&page=2&per_page=100' }),
        page({ count: 60 }),
      ],
    });
    const result = await call({
      fn: findTranscriptionsAction.run,
      ctx: makeContext({ props: { organizationId: '4130', folderId: '521', tags: ['To do', 'req_1234'], limit: 500 } }),
    });
    expect(result).toHaveLength(160);
    expect(result).toHaveProperty('0', TRANSCRIPTION_ROW_WITH_ID('tr0'));
    expect(calls).toHaveLength(2);
    expect(calls[0].query).toMatchObject({ organization_id: '4130', folder_id: '521', per_page: '100' });
    expect(calls[0].query['page']).toBeUndefined();
    expect(calls[0].search).toContain('tags[]=To+do&tags[]=req_1234');
    expect(calls[1].query).toMatchObject({ organization_id: '4130', folder_id: '521', per_page: '100', page: '2' });
  });

  it('find_transcriptions stops at the limit and leaves the organization out when none is chosen', async () => {
    const calls = stubApi({
      'GET /transcriptions': {
        results: [TRANSCRIPTION, { ...TRANSCRIPTION, id: 'tr2' }, { ...TRANSCRIPTION, id: 'tr3' }],
        _links: { next: { url: 'https://www.happyscribe.com/api/v1/transcriptions?page=2&per_page=2' } },
      },
    });
    const result = await call({ fn: findTranscriptionsAction.run, ctx: makeContext({ props: { limit: 2 } }) });
    expect(result).toEqual([TRANSCRIPTION_ROW, { ...TRANSCRIPTION_ROW, id: 'tr2' }]);
    expect(calls).toHaveLength(1);
    expect(calls[0].query).toEqual({ per_page: '2' });
  });

  it('find_transcriptions drops rows without an asked tag when HappyScribe ignores the filter, and keeps paging', async () => {
    const calls = stubApi({
      'GET /transcriptions': [
        {
          results: [{ ...TRANSCRIPTION, id: 'p1-tagged', tags: [' TO DO '] }, ...Array.from({ length: 99 }, (_, index) => ({ ...TRANSCRIPTION, id: `p1-${index}`, tags: [] }))],
          _links: { next: { url: 'https://www.happyscribe.com/api/v1/transcriptions?page=2&per_page=100' } },
        },
        {
          results: [
            { ...TRANSCRIPTION, id: 'p2-other', tags: ['Other'] },
            { ...TRANSCRIPTION, id: 'p2-tagged', tags: ['Other', 'to do'] },
            { ...TRANSCRIPTION, id: 'p2-none', tags: null },
          ],
          _links: {},
        },
      ],
    });
    const result = await call({ fn: findTranscriptionsAction.run, ctx: makeContext({ props: { tags: [' To Do '], limit: 5 } }) });
    expect(result).toEqual([
      { ...TRANSCRIPTION_ROW, id: 'p1-tagged', tags: 'TO DO' },
      { ...TRANSCRIPTION_ROW, id: 'p2-tagged', tags: 'Other, to do' },
    ]);
    expect(calls).toHaveLength(2);
    expect(calls[0].search).toContain('tags[]=To+Do');
    expect(calls[0].query).toMatchObject({ per_page: '100' });
    expect(calls[1].query).toMatchObject({ page: '2', per_page: '100' });
  });

  it('update_transcription changes only what is filled in', async () => {
    const calls = stubApi({
      'PATCH /transcriptions/tr1': { ...TRANSCRIPTION, name: 'Renamed', sharing_enabled: true, public_url: 'https://www.happyscribe.com/transcriptions/tr1/edit' },
    });
    const result = await call({
      fn: updateTranscriptionAction.run,
      ctx: makeContext({ props: { organizationId: 'wks_one', transcriptionId: 'tr1', name: ' Renamed ', sharing: 'on', folderId: '' } }),
    });
    expect(calls[0].body).toEqual({ transcription: { organization_id: 'wks_one', name: 'Renamed', sharing_enabled: true } });
    expect(result).toMatchObject({ name: 'Renamed', sharing_enabled: true, public_url: 'https://www.happyscribe.com/transcriptions/tr1/edit' });

    await call({ fn: updateTranscriptionAction.run, ctx: makeContext({ props: { organizationId: 'wks_one', transcriptionId: 'tr1', sharing: 'off', folderId: '522' } }) });
    expect(calls[1].body).toEqual({ transcription: { organization_id: 'wks_one', sharing_enabled: false, folder_id: '522' } });

    await expect(
      call({ fn: updateTranscriptionAction.run, ctx: makeContext({ props: { organizationId: 'wks_one', transcriptionId: 'tr1', name: ' ' } }) })
    ).rejects.toThrow('Nothing to change.');
    expect(calls).toHaveLength(2);
  });

  it('delete_transcription moves to the Trash unless told to delete for good', async () => {
    const calls = stubApi({ 'DELETE /transcriptions/tr1': '' });
    expect(await call({ fn: deleteTranscriptionAction.run, ctx: makeContext({ props: { transcriptionId: 'tr1' } }) })).toEqual({
      id: 'tr1',
      deleted: true,
      permanent: false,
    });
    expect(calls[0].query).toEqual({});
    expect(await call({ fn: deleteTranscriptionAction.run, ctx: makeContext({ props: { transcriptionId: 'tr1', permanent: true } }) })).toEqual({
      id: 'tr1',
      deleted: true,
      permanent: true,
    });
    expect(calls[1].query).toEqual({ permanent: 'true' });
  });

  it('get_meeting_summary returns the summary, or says why there is none', async () => {
    const calls = stubApi({ 'GET /transcriptions/tr1/summary': { summary: 'Key decisions: Q4 targets approved.' } });
    expect(await call({ fn: getMeetingSummaryAction.run, ctx: makeContext({ props: { transcriptionId: 'tr1' } }) })).toEqual({
      transcription_id: 'tr1',
      summary: 'Key decisions: Q4 targets approved.',
    });
    expect(requests(calls)).toEqual(['GET /transcriptions/tr1/summary']);
    stubApi({
      'GET /transcriptions/tr1/summary': { status: 404, body: { errors: [{ code: 'not_found', message: 'No summary available for this transcription' }] } },
    });
    await expect(call({ fn: getMeetingSummaryAction.run, ctx: makeContext({ props: { transcriptionId: 'tr1' } }) })).rejects.toThrow(
      'HappyScribe has no summary for this transcription. Either it is not a meeting the notetaker recorded, the summary is not written yet'
    );
  });
});

describe('exports', () => {
  const exported = ({ state, link, format = 'txt', ids = ['tr1'] }: { state: string; link?: string; format?: string; ids?: string[] }) => ({
    id: 'ex1',
    state,
    format,
    show_timestamps: true,
    show_speakers: false,
    show_comments: false,
    show_highlights: false,
    transcription_ids: ids,
    ...(link === undefined ? {} : { download_link: link }),
  });
  const ROW = {
    id: 'ex1',
    state: 'ready',
    format: 'txt',
    show_timestamps: true,
    show_speakers: false,
    show_comments: false,
    show_highlights: false,
    transcription_ids: 'tr1',
    download_link: 'https://files.example.com/exports/tr1.txt?sig=abc',
  };

  it('waits for a text export and returns its content', async () => {
    vi.useFakeTimers();
    const calls = stubApi({
      'POST /exports': exported({ state: 'pending' }),
      'GET /exports/ex1': [exported({ state: 'processing' }), exported({ state: 'ready', link: ROW.download_link })],
      'GET https://files.example.com/exports/tr1.txt': 'Carmen: Hello',
    });
    const files = makeFiles();
    const pending = call({
      fn: exportTranscriptionAction.run,
      ctx: makeContext({ props: { transcriptionIds: ['tr1'], format: 'txt', showTimestamps: true, timestampsFrequency: '30s' }, extra: { files } }),
    });
    await vi.advanceTimersByTimeAsync(10000);
    expect(await pending).toEqual({ ...ROW, content: 'Carmen: Hello', file: null, timed_out: false, note: null });
    expect(requests(calls)).toEqual(['POST /exports', 'GET /exports/ex1', 'GET /exports/ex1', 'GET https://files.example.com/exports/tr1.txt']);
    expect(calls[0].body).toEqual({ export: { format: 'txt', transcription_ids: ['tr1'], show_timestamps: true, timestamps_frequency: '30s' } });
    expect(calls[3].headers['authorization']).toBeUndefined();
    expect(files.write).not.toHaveBeenCalled();
  });

  it('saves a PDF, and an export of several transcriptions, as a file', async () => {
    stubApi({
      'POST /exports': exported({ state: 'ready', format: 'pdf', link: 'https://files.example.com/exports/tr1.pdf' }),
      'GET https://files.example.com/exports/tr1.pdf': Buffer.from('%PDF'),
    });
    const files = makeFiles();
    const result = await call({
      fn: exportTranscriptionAction.run,
      ctx: makeContext({ props: { transcriptionIds: ['tr1'], format: 'pdf', showHighlights: true, showHighlightsOnly: true }, extra: { files } }),
    });
    expect(result).toMatchObject({ state: 'ready', content: null, file: 'file://happyscribe-export-ex1.pdf#4' });

    const calls = stubApi({
      'POST /exports': exported({ state: 'ready', ids: ['tr1', 'tr2'], link: 'https://files.example.com/exports/bundle' }),
      'GET https://files.example.com/exports/bundle': Buffer.from('PK'),
    });
    const several = await call({
      fn: exportTranscriptionAction.run,
      ctx: makeContext({ props: { transcriptionIds: ['tr1', 'tr2'], format: 'txt' }, extra: { files } }),
    });
    expect(calls[0].body).toEqual({ export: { format: 'txt', transcription_ids: ['tr1', 'tr2'] } });
    expect(several).toMatchObject({ transcription_ids: 'tr1, tr2', content: null, file: 'file://happyscribe-export-ex1.zip#2' });
  });

  it('returns only the link for source audio, and takes one transcription at a time', async () => {
    const calls = stubApi({ 'POST /exports': exported({ state: 'ready', format: 'mp3', link: 'https://media.example.com/tr1.mp3?sig=abc' }) });
    const result = await call({ fn: exportTranscriptionAction.run, ctx: makeContext({ props: { transcriptionIds: ['tr1'], format: 'mp3' } }) });
    expect(calls).toHaveLength(1);
    expect(result).toMatchObject({ download_link: 'https://media.example.com/tr1.mp3?sig=abc', content: null, file: null, note: expect.stringContaining('expires soon') });
    await expect(
      call({ fn: exportTranscriptionAction.run, ctx: makeContext({ props: { transcriptionIds: ['tr1', 'tr2'], format: 'mp4' } }) })
    ).rejects.toThrow('HappyScribe exports the source audio or video of one transcription at a time');
    expect(calls).toHaveLength(1);
  });

  it('returns at once when told not to wait, and gives up after 2 minutes without failing the step', async () => {
    const calls = stubApi({ 'POST /exports': exported({ state: 'pending' }) });
    const result = await call({ fn: exportTranscriptionAction.run, ctx: makeContext({ props: { transcriptionIds: ['tr1'], format: 'srt', wait: false } }) });
    expect(calls).toHaveLength(1);
    expect(result).toMatchObject({ id: 'ex1', state: 'pending', content: null, file: null, timed_out: false, note: expect.stringContaining('Get Export') });

    vi.useFakeTimers();
    const slow = stubApi({ 'POST /exports': exported({ state: 'pending' }), 'GET /exports/ex1': exported({ state: 'processing' }) });
    const pending = call({ fn: exportTranscriptionAction.run, ctx: makeContext({ props: { transcriptionIds: ['tr1'], format: 'srt', wait: true } }) });
    await vi.advanceTimersByTimeAsync(150000);
    expect(await pending).toMatchObject({ id: 'ex1', state: 'processing', content: null, timed_out: true, note: expect.stringContaining('after 2 minutes') });
    expect(slow).toHaveLength(25);
  });

  it('fails when HappyScribe could not make the export', async () => {
    vi.useFakeTimers();
    stubApi({ 'POST /exports': exported({ state: 'pending' }), 'GET /exports/ex1': exported({ state: 'failed' }) });
    const pending = call({ fn: exportTranscriptionAction.run, ctx: makeContext({ props: { transcriptionIds: ['tr1'], format: 'txt' } }) });
    const failure = expect(pending).rejects.toThrow('HappyScribe could not make the export (state: failed)');
    await vi.advanceTimersByTimeAsync(5000);
    await failure;
  });

  it('get_export reads one export', async () => {
    const calls = stubApi({ 'GET /exports/ex1': exported({ state: 'ready', link: ROW.download_link }) });
    expect(await call({ fn: getExportAction.run, ctx: makeContext({ props: { exportId: ' ex1 ' } }) })).toEqual(ROW);
    expect(requests(calls)).toEqual(['GET /exports/ex1']);
  });
});

describe('translations', () => {
  const task = (extra: Record<string, unknown>) => ({ id: 'task1', state: 'working', failureReason: null, progressPercent: null, targetLanguage: 'es', ...extra });

  it('translate_transcription starts the task and waits for the translated transcription', async () => {
    vi.useFakeTimers();
    const calls = stubApi({
      'POST /task/transcription_translation': task({}),
      'GET /task/transcription_translation/task1': [task({}), task({ state: 'done', progressPercent: 100, translatedTranscriptionId: 'tr2' })],
    });
    const pending = call({ fn: translateTranscriptionAction.run, ctx: makeContext({ props: { transcriptionId: 'tr1', targetLanguage: 'es' } }) });
    await vi.advanceTimersByTimeAsync(10000);
    expect(await pending).toEqual({
      id: 'task1',
      state: 'done',
      failure_reason: null,
      progress_percent: 100,
      target_language: 'es',
      translated_transcription_id: 'tr2',
      timed_out: false,
      note: null,
    });
    expect(calls[0].body).toEqual({ source_transcription_id: 'tr1', target_language: 'es' });
    expect(calls).toHaveLength(3);
  });

  it('translate_transcription returns at once when told not to wait, and fails with the reason HappyScribe gives', async () => {
    const calls = stubApi({ 'POST /task/transcription_translation': task({}) });
    const result = await call({ fn: translateTranscriptionAction.run, ctx: makeContext({ props: { transcriptionId: 'tr1', targetLanguage: 'es', wait: false } }) });
    expect(calls).toHaveLength(1);
    expect(result).toMatchObject({ id: 'task1', state: 'working', translated_transcription_id: null, note: expect.stringContaining('Get Translation Task') });

    vi.useFakeTimers();
    stubApi({
      'POST /task/transcription_translation': task({}),
      'GET /task/transcription_translation/task1': task({ state: 'failed', failureReason: 'unsupported_language' }),
    });
    const pending = call({ fn: translateTranscriptionAction.run, ctx: makeContext({ props: { transcriptionId: 'tr1', targetLanguage: 'es' } }) });
    const failure = expect(pending).rejects.toThrow('HappyScribe could not translate the transcription: unsupported_language.');
    await vi.advanceTimersByTimeAsync(5000);
    await failure;
  });

  it('get_translation_task reads one task', async () => {
    const calls = stubApi({ 'GET /task/transcription_translation/task1': task({ state: 'done', translatedTranscriptionId: 'tr2' }) });
    expect(await call({ fn: getTranslationTaskAction.run, ctx: makeContext({ props: { taskId: 'task1' } }) })).toMatchObject({
      id: 'task1',
      state: 'done',
      translated_transcription_id: 'tr2',
    });
    expect(requests(calls)).toEqual(['GET /task/transcription_translation/task1']);
  });
});

describe('orders', () => {
  it('create_order sends a quote by default, with numeric glossary and style guide IDs', async () => {
    const calls = stubApi({ 'POST /orders': ORDER });
    const result = await call({
      fn: createOrderAction.run,
      ctx: makeContext({
        props: {
          mediaUrl: ' https://example.com/a.mp3 ',
          language: 'es-ES',
          organizationId: 'wks_one',
          service: 'pro',
          name: 'My transcription',
          tags: ['To do'],
          glossaryIds: ['1', '2'],
          styleGuideId: '5',
          boost: true,
          webhookUrl: 'https://hooks.example.com/order',
        },
      }),
    });
    expect(requests(calls)).toEqual(['POST /orders']);
    expect(calls[0].body).toEqual({
      order: {
        url: 'https://example.com/a.mp3',
        language: 'es-ES',
        organization_id: 'wks_one',
        confirm: false,
        service: 'pro',
        name: 'My transcription',
        tags: ['To do'],
        boost: true,
        webhook_url: 'https://hooks.example.com/order',
        glossary_ids: [1, 2],
        style_guide_id: 5,
      },
    });
    expect(result).toEqual(ORDER_ROW);
  });

  it('create_order confirms only when asked to', async () => {
    const calls = stubApi({ 'GET /organizations': ONE_ORGANIZATION, 'POST /orders': { ...ORDER, state: 'submitted' } });
    await call({
      fn: createOrderAction.run,
      ctx: makeContext({ props: { mediaUrl: 'https://example.com/a.mp3', language: 'en-US', confirm: true, isSubtitle: true, folder: 'Clients/Acme' } }),
    });
    expect(calls[1].body).toEqual({
      order: { url: 'https://example.com/a.mp3', language: 'en-US', organization_id: 'wks_one', confirm: true, is_subtitle: true, folder: 'Clients/Acme' },
    });
  });

  it('create_translation_order sends the source, the languages and no confirmation', async () => {
    const calls = stubApi({ 'POST /orders/translation': ORDER });
    const result = await call({
      fn: createTranslationOrderAction.run,
      ctx: makeContext({ props: { transcriptionId: 'tr1', targetLanguages: ['es', 'fr'], service: 'auto', tags: [] } }),
    });
    expect(calls[0].body).toEqual({ order: { source_transcription_id: 'tr1', target_languages: ['es', 'fr'], confirm: false, service: 'auto' } });
    expect(result).toEqual(ORDER_ROW);
    await expect(
      call({ fn: createTranslationOrderAction.run, ctx: makeContext({ props: { transcriptionId: 'tr1', targetLanguages: [] } }) })
    ).rejects.toThrow('Choose at least one Target Language');
  });

  it('get_order returns the order as flat fields, with the failure details of a failed one', async () => {
    const calls = stubApi({
      'GET /orders/ord1': [
        ORDER,
        {
          id: 'ord1',
          state: 'failed',
          failure_reason: 'ingestion_failed',
          ingestions: [{ id: 41, name: 'u', state: 'failed', failure_reason: 'failed_import', failure_message: 'Unable to access the file.' }],
        },
      ],
    });
    expect(await call({ fn: getOrderAction.run, ctx: makeContext({ props: { orderId: 'ord1' } }) })).toEqual(ORDER_ROW);
    const failed = await call({ fn: getOrderAction.run, ctx: makeContext({ props: { orderId: 'ord1' } }) });
    expect(Object.keys(failed ?? {})).toEqual(Object.keys(ORDER_ROW));
    expect(failed).toMatchObject({
      state: 'failed',
      failure_reason: 'ingestion_failed',
      ingestion_states: 'failed',
      ingestion_failure_messages: 'Unable to access the file.',
      transcription_id: null,
    });
    expect(requests(calls)).toEqual(['GET /orders/ord1', 'GET /orders/ord1']);
  });

  it('confirm_order submits the order, and says to wait while the media is still being ingested', async () => {
    const calls = stubApi({ 'POST /orders/ord1/confirm': { ...ORDER, state: 'submitted' } });
    expect(await call({ fn: confirmOrderAction.run, ctx: makeContext({ props: { orderId: ' ord1 ' } }) })).toMatchObject({ id: 'ord1', state: 'submitted' });
    expect(calls[0].body).toBeUndefined();
    stubApi({ 'POST /orders/ord1/confirm': { status: 409, body: { error: 'Order media is still being ingested' } } });
    await expect(call({ fn: confirmOrderAction.run, ctx: makeContext({ props: { orderId: 'ord1' } }) })).rejects.toThrow(
      'HappyScribe is still ingesting the media of this order, so it cannot be confirmed yet. Wait a minute'
    );
    stubApi({ 'POST /orders/ord1/confirm': { status: 400, body: { error: 'Order was already submitted' } } });
    await expect(call({ fn: confirmOrderAction.run, ctx: makeContext({ props: { orderId: 'ord1' } }) })).rejects.toThrow(
      'HappyScribe refused the request: Order was already submitted'
    );
  });
});

describe('meetings', () => {
  it('send_notetaker_to_meeting sends only the settings that are filled in', async () => {
    const calls = stubApi({ 'POST /meetings': { status: 201, body: MEETING } });
    const result = await call({
      fn: sendNotetakerToMeetingAction.run,
      ctx: makeContext({
        props: {
          meetingUrl: ' https://zoom.us/j/123456789 ',
          organizationId: 'wks_one',
          joinAt: '2026-07-20T14:00:00Z',
          language: 'auto',
          participants: [
            { email: 'carmen@example.com', name: 'Carmen' },
            { email: '', name: ' ' },
          ],
          metadata: { partner_meeting_id: 'meeting-123' },
          botName: 'Acme Notetaker',
          recordingMode: 'audio_only',
          silenceDetection: 'off',
          glossaryIds: ['7'],
          destinationFolderId: '521',
          accessLevel: 'private',
        },
      }),
    });
    expect(requests(calls)).toEqual(['POST /meetings']);
    expect(calls[0].body).toEqual({
      organization_id: 'wks_one',
      meeting_url: 'https://zoom.us/j/123456789',
      join_at: '2026-07-20T14:00:00Z',
      language: 'auto',
      participants: [{ email: 'carmen@example.com', name: 'Carmen' }],
      metadata: { partner_meeting_id: 'meeting-123' },
      settings: {
        bot_name: 'Acme Notetaker',
        recording_mode: 'audio_only',
        silence_detection: false,
        glossaries: [7],
        destination_folder_id: 521,
        access_level: 'private',
      },
    });
    expect(result).toEqual({
      meeting_id: 'mtg_1',
      status: 'queued',
      meeting_url: 'https://zoom.us/j/123456789',
      join_at: '2026-07-20T14:00:00Z',
      language: 'en',
      transcription_id: null,
      summary: null,
      failure_reason: null,
      provider_failure_reason: null,
      participant_names: 'Carmen',
      participant_emails: 'carmen@example.com, bob@example.com',
      transcript_text: '',
      settings_bot_name: 'Acme Notetaker',
      settings_silence_detection: true,
      settings_glossaries: '',
      settings_destination_folder_id: null,
      settings_access_level: 'private',
      metadata_partner_meeting_id: 'meeting-123',
      metadata_deal_stage: 'won',
    });
  });

  it('send_notetaker_to_meeting needs only the link when the key has one organization, and refuses a large picture', async () => {
    const calls = stubApi({ 'GET /organizations': ONE_ORGANIZATION, 'POST /meetings': MEETING });
    await call({ fn: sendNotetakerToMeetingAction.run, ctx: makeContext({ props: { meetingUrl: 'https://meet.google.com/abc-defg-hij' } }) });
    expect(calls[1].body).toEqual({ organization_id: 'wks_one', meeting_url: 'https://meet.google.com/abc-defg-hij' });
    await expect(
      call({
        fn: sendNotetakerToMeetingAction.run,
        ctx: makeContext({ props: { meetingUrl: 'https://zoom.us/j/1', botAvatar: { filename: 'a.jpg', data: Buffer.alloc(300000), base64: '' } } }),
      })
    ).rejects.toThrow('The Notetaker Picture is too large');
    expect(calls).toHaveLength(2);
  });

  it('get_meeting joins the transcript into text and keeps the paragraphs as rows', async () => {
    const word = (text: string) => ({ text, type: 'word', data_start: 0, data_end: 0.4, confidence: 0.99 });
    const calls = stubApi({
      'GET /meetings/mtg_1': {
        ...MEETING,
        status: 'completed',
        transcription_id: 'tr1',
        summary: 'Carmen agreed to send the budget by Friday.',
        transcript: [
          { data_start: 0.0, data_end: 1.2, speaker: 'Carmen', words: [word('Hello'), word(','), word('everyone'), word('.')] },
          { data_start: 1.5, data_end: 2.2, speaker: null, words: [word('Hi '), word('Carmen')] },
        ],
      },
    });
    const result = await call({ fn: getMeetingAction.run, ctx: makeContext({ props: { meetingId: ' mtg_1 ' } }) });
    expect(requests(calls)).toEqual(['GET /meetings/mtg_1']);
    expect(result).toMatchObject({
      meeting_id: 'mtg_1',
      status: 'completed',
      transcription_id: 'tr1',
      summary: 'Carmen agreed to send the budget by Friday.',
      transcript_text: 'Carmen: Hello, everyone.\nHi Carmen',
      paragraphs: [
        { speaker: 'Carmen', start_seconds: 0, end_seconds: 1.2, text: 'Hello, everyone.' },
        { speaker: null, start_seconds: 1.5, end_seconds: 2.2, text: 'Hi Carmen' },
      ],
    });
  });
});

describe('dropdowns', () => {
  const auth = { secret_text: API_KEY };

  it('lists organizations by name, keeping the ID as text', async () => {
    stubApi({ 'GET /organizations': ONE_ORGANIZATION });
    expect(await call({ fn: getTranscriptionAction.props.organizationId.options, ctx: { auth } })).toEqual({
      options: [{ label: 'Acme Corp', value: 'wks_one' }],
      disabled: false,
    });
  });

  it('lists the newest transcriptions of the chosen organization by name and date', async () => {
    const calls = stubApi({ 'GET /transcriptions': { results: [TRANSCRIPTION, { id: 'tr2', name: '', createdAt: '2026-07-21T08:00:00Z' }] } });
    expect(await call({ fn: getTranscriptionAction.props.transcriptionId.options, ctx: { auth, organizationId: 'wks_one' } })).toEqual({
      options: [
        { label: 'interview1.mov (2026-07-20)', value: 'tr1' },
        { label: 'Untitled (2026-07-21)', value: 'tr2' },
      ],
      disabled: false,
    });
    expect(calls[0].query).toEqual({ organization_id: 'wks_one', per_page: '100' });
    await call({ fn: exportTranscriptionAction.props.transcriptionIds.options, ctx: { auth } });
    expect(calls[1].query).toEqual({ per_page: '100' });
  });

  it('lists glossaries and style guides of the only organization when none is chosen', async () => {
    const calls = stubApi({
      'GET /organizations': ONE_ORGANIZATION,
      'GET /glossaries': { glossaries: [{ id: 1, name: 'Medical Terms', source_language: 'en', target_languages: ['es'] }] },
      'GET /style_guides': { style_guides: [] },
    });
    expect(await call({ fn: createOrderAction.props.glossaryIds.options, ctx: { auth } })).toEqual({
      options: [{ label: 'Medical Terms / en', value: '1' }],
      disabled: false,
    });
    expect(requests(calls)).toEqual(['GET /organizations', 'GET /glossaries']);
    expect(calls[1].query).toEqual({ organization_id: 'wks_one' });
    expect(await call({ fn: createOrderAction.props.styleGuideId.options, ctx: { auth, organizationId: '4130' } })).toEqual({
      options: [],
      disabled: true,
      placeholder: 'This organization has no style guides. Create one in HappyScribe first.',
    });
    expect(calls.at(-1)?.query).toEqual({ organization_id: '4130' });
  });

  it('explains an unconnected, ambiguous or refused list instead of failing', async () => {
    expect(await call({ fn: getTranscriptionAction.props.organizationId.options, ctx: {} })).toEqual({
      options: [],
      disabled: true,
      placeholder: 'Please connect your HappyScribe account first',
    });
    stubApi({ 'GET /organizations': { organizations: [{ id: 'wks_one' }, { id: 'wks_two' }] } });
    expect(await call({ fn: createOrderAction.props.glossaryIds.options, ctx: { auth } })).toMatchObject({
      disabled: true,
      placeholder: expect.stringContaining('belongs to 2 organizations'),
    });
    stubApi({ 'GET /transcriptions': { status: 404, body: { errors: [{ code: 'not_found', message: 'Workspace not found' }] } } });
    expect(await call({ fn: getTranscriptionAction.props.transcriptionId.options, ctx: { auth, organizationId: 'nope' } })).toEqual({
      options: [],
      disabled: true,
      placeholder: 'HappyScribe could not find that: Workspace not found',
    });
  });

  it('offers every documented language and export format', () => {
    expect(createTranscriptionAction.props.language.options.options).toHaveLength(141);
    expect(createTranscriptionAction.props.language.options.options).toContainEqual({ label: 'English (United Kingdom)', value: 'en-GB' });
    expect(createTranscriptionAction.props.language.options.options).toContainEqual({ label: 'Amharic (Ethiopia) (automatic only)', value: 'am-ET' });
    expect(sendNotetakerToMeetingAction.props.language.options.options[0]).toEqual({ label: 'Detect automatically', value: 'auto' });
    expect(translateTranscriptionAction.props.targetLanguage.options.options).toHaveLength(72);
    expect(translateTranscriptionAction.props.targetLanguage.options.options).toContainEqual({ label: 'Portuguese (Brazil)', value: 'pt-BR' });
    expect(exportTranscriptionAction.props.format.options.options.map((option) => option.value)).toEqual([
      'txt',
      'docx',
      'pdf',
      'srt',
      'vtt',
      'stl',
      'avid',
      'avid_script',
      'avid_ds_subtitles',
      'avid_edl',
      'facebook_srt',
      'html',
      'premiere',
      'maxqda',
      'json',
      'fcp',
      'edl',
      'csv',
      'xlsx',
      'mp3',
      'mp4',
    ]);
  });
});

describe('meeting triggers', () => {
  const SECRET = 'whsec_test-signing-secret';
  const trigger = happyScribeMeetingTriggers.find((item) => item.name === 'meeting_summary_ready');
  const event = {
    id: 'evt_1',
    type: 'meeting.summary_ready',
    created_at: '2026-07-20T14:32:08Z',
    data: {
      object: {
        ...MEETING,
        status: 'completed',
        transcription_id: 'tr1',
        summary: 'Carmen agreed to send the budget by Friday.',
        transcript: [{ data_start: 0, data_end: 1.2, speaker: 'Carmen', words: [{ text: 'Hello', type: 'word' }] }],
      },
    },
  };

  function delivery({ body = event, secret = SECRET, stamped = true }: { body?: Record<string, unknown>; secret?: string; stamped?: boolean }) {
    const rawBody = JSON.stringify(body);
    const sign = (input: string) => createHmac('sha256', secret).update(input).digest('hex');
    return {
      body,
      rawBody,
      headers: {
        'x-happyscribe-event': String(body['type']),
        'x-webhook-signature': `sha256=${sign(rawBody)}`,
        ...(stamped ? { 'x-happyscribe-signature': `t=1784558000,v1=${sign(`1784558000.${rawBody}`)}` } : {}),
      },
      queryParams: {},
    };
  }

  function run({ store, payload, secret = SECRET }: { store: ReturnType<typeof makeStore>; payload: unknown; secret?: string }) {
    return call({ fn: trigger?.run, ctx: makeContext({ props: { signingSecret: secret }, extra: { store, payload } }) });
  }

  it('shows the setup steps with the trigger address and its own event', () => {
    expect(trigger?.props.instructions.description).toContain('{{webhookUrl}}');
    expect(trigger?.props.instructions.description).toContain('Tick only the event **meeting.summary_ready**');
    expect(trigger?.props.signingSecret.required).toBe(true);
  });

  it('registers nothing in HappyScribe, and refuses a secret that is not a signing secret', async () => {
    const calls = stubApi({});
    await call({ fn: trigger?.onEnable, ctx: makeContext({ props: { signingSecret: ` ${SECRET} ` }, extra: { webhookUrl: 'https://flows.example.com/hook/1' } }) });
    await expect(call({ fn: trigger?.onEnable, ctx: makeContext({ props: { signingSecret: API_KEY } }) })).rejects.toThrow(
      'The Signing Secret should start with whsec_'
    );
    const store = makeStore();
    store.data.set('happy_scribe_seen_events', ['evt_1']);
    await call({ fn: trigger?.onDisable, ctx: makeContext({ extra: { store } }) });
    expect(store.data.size).toBe(0);
    expect(calls).toHaveLength(0);
  });

  it('returns a signed event once, as flat fields without the secret', async () => {
    const store = makeStore();
    const first = await run({ store, payload: delivery({}) });
    expect(first).toEqual([
      {
        event_id: 'evt_1',
        event_type: 'meeting.summary_ready',
        event_created_at: '2026-07-20T14:32:08Z',
        meeting_id: 'mtg_1',
        status: 'completed',
        meeting_url: 'https://zoom.us/j/123456789',
        join_at: '2026-07-20T14:00:00Z',
        language: 'en',
        transcription_id: 'tr1',
        summary: 'Carmen agreed to send the budget by Friday.',
        failure_reason: null,
        provider_failure_reason: null,
        participant_names: 'Carmen',
        participant_emails: 'carmen@example.com, bob@example.com',
        transcript_text: 'Carmen: Hello',
        settings_bot_name: 'Acme Notetaker',
        settings_silence_detection: true,
        settings_glossaries: '',
        settings_destination_folder_id: null,
        settings_access_level: 'private',
        metadata_partner_meeting_id: 'meeting-123',
        metadata_deal_stage: 'won',
      },
    ]);
    expect(JSON.stringify(first)).not.toContain(SECRET);
    expect(JSON.stringify([...store.data.values()])).not.toContain(SECRET);
    expect(await run({ store, payload: delivery({}) })).toEqual([]);
    expect(await run({ store, payload: delivery({ body: { ...event, id: 'evt_2' } }) })).toHaveLength(1);
  });

  it('accepts a delivery that carries only the raw-body signature, whatever the case of the header name', async () => {
    const plain = delivery({ stamped: false });
    const payload = { ...plain, headers: { 'X-Webhook-Signature': plain.headers['x-webhook-signature'] } };
    expect(await run({ store: makeStore(), payload })).toHaveLength(1);
    expect(await run({ store: makeStore(), payload: plain, secret: ` ${SECRET}\n` })).toHaveLength(1);
  });

  it.each([
    ['a wrong secret', delivery({ secret: 'whsec_another-signing-secret' })],
    ['a changed body', { ...delivery({}), rawBody: JSON.stringify({ ...event, id: 'evt_9' }) }],
    ['no signature', { ...delivery({}), headers: {} }],
    ['a signature without the sha256= prefix', { ...delivery({}), headers: { 'x-webhook-signature': delivery({}).headers['x-webhook-signature'].slice(7) } }],
    ['only the timestamped signature', { ...delivery({}), headers: { 'x-happyscribe-signature': delivery({}).headers['x-happyscribe-signature'] ?? '' } }],
    [
      'a good raw-body signature but a bad timestamped one',
      { ...delivery({}), headers: { ...delivery({}).headers, 'x-happyscribe-signature': `t=1784558000,v1=${'0'.repeat(64)}` } },
    ],
    ['a timestamped signature that cannot be read', { ...delivery({}), headers: { ...delivery({}).headers, 'x-happyscribe-signature': 'nonsense' } }],
    ['no raw body', { ...delivery({}), rawBody: undefined }],
    ['another event', delivery({ body: { ...event, type: 'meeting.failed' } })],
  ])('ignores a delivery with %s', async (_, payload) => {
    const store = makeStore();
    expect(await run({ store, payload })).toEqual([]);
    expect(store.data.size).toBe(0);
  });

  it('does not reject an old delivery, and remembers the last 200 event IDs', async () => {
    const store = makeStore();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2030-01-01T00:00:00Z'));
    expect(await run({ store, payload: delivery({}) })).toHaveLength(1);
    vi.useRealTimers();
    for (const index of Array.from({ length: 210 }, (_, item) => item)) {
      await run({ store, payload: delivery({ body: { ...event, id: `evt_n${index}` } }) });
    }
    expect(store.data.get('happy_scribe_seen_events')).toHaveLength(200);
  });

  it('tests with sample data shaped like the event of each trigger', async () => {
    const calls = stubApi({});
    expect(await call({ fn: trigger?.test, ctx: makeContext({ props: { signingSecret: SECRET } }) })).toEqual([trigger?.sampleData]);
    expect(calls).toHaveLength(0);
    expect(trigger?.sampleData).toMatchObject({
      event_type: 'meeting.summary_ready',
      status: 'completed',
      summary: 'Carmen agreed to send the budget by Friday.',
      transcript_text: 'Carmen: I will send the budget by Friday.',
      metadata_partner_meeting_id: 'meeting-123',
    });
    const failed = happyScribeMeetingTriggers.find((item) => item.name === 'meeting_failed');
    expect(failed?.sampleData).toMatchObject({ event_type: 'meeting.failed', status: 'failed', failure_reason: 'no_recording', transcript_text: '' });
    for (const item of happyScribeMeetingTriggers) {
      expect(Object.keys(item.sampleData ?? {}), item.name).toEqual(Object.keys(trigger?.sampleData ?? {}));
    }
  });
});

describe('transcription triggers', () => {
  const list = (items: [string, string][]) => ({ results: items.map(([id, state]) => ({ ...TRANSCRIPTION, id, state })) });

  it('transcription_completed fires once for each finished transcription, also one that finishes after a newer one', async () => {
    const calls = stubApi({
      'GET /transcriptions': [
        list([
          ['b', 'automatic_done'],
          ['a', 'ingesting'],
        ]),
        list([
          ['c', 'automatic_transcribing'],
          ['b', 'automatic_done'],
          ['a', 'automatic_done'],
        ]),
        list([
          ['c', 'automatic_transcribing'],
          ['b', 'automatic_done'],
          ['a', 'automatic_done'],
        ]),
        list([
          ['c', 'automatic_done'],
          ['b', 'automatic_done'],
          ['a', 'failed'],
        ]),
      ],
    });
    const store = makeStore();
    const ctx = makeContext({ props: { organizationId: 'wks_one', folderId: '521' }, extra: { store } });
    await call({ fn: transcriptionCompletedTrigger.onEnable, ctx });
    expect(calls[0].query).toEqual({ organization_id: 'wks_one', folder_id: '521', per_page: '100' });
    expect(await call({ fn: transcriptionCompletedTrigger.run, ctx })).toEqual([TRANSCRIPTION_ROW_WITH_ID('a')]);
    expect(await call({ fn: transcriptionCompletedTrigger.run, ctx })).toEqual([]);
    expect(await call({ fn: transcriptionCompletedTrigger.run, ctx })).toEqual([TRANSCRIPTION_ROW_WITH_ID('c')]);
    expect(store.data.get('happy_scribe_finished_transcriptions')).toEqual(['c', 'b', 'a']);
  });

  it('transcription_completed keeps its memory on a republish and starts quietly without one', async () => {
    stubApi({ 'GET /transcriptions': list([['b', 'automatic_done']]) });
    const store = makeStore();
    store.data.set('happy_scribe_finished_transcriptions', ['a']);
    const ctx = makeContext({ extra: { store, isRepublish: true } });
    await call({ fn: transcriptionCompletedTrigger.onDisable, ctx });
    await call({ fn: transcriptionCompletedTrigger.onEnable, ctx });
    expect(store.data.get('happy_scribe_finished_transcriptions')).toEqual(['a']);
    expect(await call({ fn: transcriptionCompletedTrigger.run, ctx })).toEqual([TRANSCRIPTION_ROW_WITH_ID('b')]);

    const fresh = makeStore();
    expect(await call({ fn: transcriptionCompletedTrigger.run, ctx: makeContext({ extra: { store: fresh } }) })).toEqual([]);
    expect(fresh.data.get('happy_scribe_finished_transcriptions')).toEqual(['b']);
    await call({ fn: transcriptionCompletedTrigger.onDisable, ctx: makeContext({ extra: { store: fresh } }) });
    expect(fresh.data.size).toBe(0);
  });

  it('transcription_completed tests with finished transcriptions only', async () => {
    stubApi({
      'GET /transcriptions': list([
        ['b', 'ingesting'],
        ['a', 'automatic_done'],
      ]),
    });
    expect(await call({ fn: transcriptionCompletedTrigger.test, ctx: makeContext({}) })).toEqual([TRANSCRIPTION_ROW_WITH_ID('a')]);
    expect(transcriptionCompletedTrigger.sampleData).toMatchObject({ state: 'automatic_done', folder_name: 'Marketing interviews', tags: 'To do' });
  });

  it('new_transcription remembers the newest transcription when enabled and returns only newer ones, in any state', async () => {
    const calls = stubApi({
      'GET /transcriptions': [
        list([
          ['b', 'automatic_done'],
          ['a', 'automatic_done'],
        ]),
        list([
          ['d', 'ingesting'],
          ['c', 'failed'],
          ['b', 'automatic_done'],
          ['a', 'automatic_done'],
        ]),
        list([
          ['d', 'automatic_done'],
          ['c', 'failed'],
        ]),
      ],
    });
    const ctx = makeContext({ props: { organizationId: 'wks_one' } });
    await call({ fn: newTranscriptionTrigger.onEnable, ctx });
    expect(calls[0].query).toEqual({ organization_id: 'wks_one', per_page: '100' });
    expect(await call({ fn: newTranscriptionTrigger.run, ctx })).toEqual([
      { ...TRANSCRIPTION_ROW, id: 'd', state: 'ingesting' },
      { ...TRANSCRIPTION_ROW, id: 'c', state: 'failed' },
    ]);
    expect(await call({ fn: newTranscriptionTrigger.run, ctx })).toEqual([]);
    expect(newTranscriptionTrigger.sampleData).toMatchObject({ state: 'ingesting', created_at: '2026-07-20T14:31:29.799+00:00' });
  });
});

function TRANSCRIPTION_ROW_WITH_ID(id: string) {
  return { ...TRANSCRIPTION_ROW, id };
}
