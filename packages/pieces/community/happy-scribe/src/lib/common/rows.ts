import { happyScribeApi } from './client';

export const happyScribeRows = { transcription, exported, translationTask, order, meeting, paragraphs };

function transcription(value: unknown): Record<string, unknown> {
  const item = happyScribeApi.isRecord(value) ? value : {};
  const read = (key: string) => happyScribeApi.field({ item, key });
  const folder = happyScribeApi.isRecord(item['folder']) ? item['folder'] : {};
  const links = happyScribeApi.isRecord(item['_links']) && happyScribeApi.isRecord(item['_links']['self']) ? item['_links']['self'] : {};
  const call = happyScribeApi.isRecord(item['meeting']) ? item['meeting'] : {};
  const readCall = (key: string) => happyScribeApi.field({ item: call, key });
  const organizer = happyScribeApi.isRecord(call['organizer']) ? call['organizer'] : {};
  const invited = people(call['participants']);
  return {
    id: item['id'] ?? null,
    name: item['name'] ?? null,
    state: item['state'] ?? null,
    language: item['language'] ?? null,
    is_subtitle: read('is_subtitle'),
    created_at: read('created_at'),
    updated_at: read('updated_at'),
    folder_id: folder['id'] ?? null,
    folder_name: folder['name'] ?? null,
    tags: happyScribeApi.strings(item['tags']).join(', '),
    audio_length_in_seconds: read('audio_length_in_seconds'),
    cost_in_cents: read('cost_in_cents'),
    refunded: item['refunded'] ?? null,
    sharing_enabled: read('sharing_enabled'),
    public_url: read('public_url'),
    failure_reason: read('failure_reason'),
    failure_message: read('failure_message'),
    delivery_estimated_at: read('delivery_estimated_at'),
    audio_url: read('audio_url'),
    video_url: read('video_url'),
    soundwave_url: read('soundwave_url'),
    editor_url: happyScribeApi.field({ item: links, key: 'editor_url' }),
    download_url: happyScribeApi.field({ item: links, key: 'download_url' }),
    origin: item['origin'] ?? null,
    recording_platform: read('recording_platform'),
    speaker_names: happyScribeApi
      .records(item['speakers'])
      .flatMap((speaker) => happyScribeApi.text(speaker['name']) ?? happyScribeApi.text(speaker['label']) ?? [])
      .join(', '),
    meeting_title: call['title'] ?? null,
    meeting_url: call['url'] ?? null,
    meeting_platform: call['platform'] ?? null,
    meeting_start_time: readCall('start_time'),
    meeting_end_time: readCall('end_time'),
    meeting_organizer_name: organizer['name'] ?? null,
    meeting_organizer_email: organizer['email'] ?? null,
    meeting_participant_names: invited.names,
    meeting_participant_emails: invited.emails,
    meeting_summary_url: readCall('summary_url'),
  };
}

function exported(value: unknown): Record<string, unknown> {
  const item = happyScribeApi.isRecord(value) ? value : {};
  const read = (key: string) => happyScribeApi.field({ item, key });
  return {
    id: item['id'] ?? null,
    state: item['state'] ?? null,
    format: item['format'] ?? null,
    show_timestamps: read('show_timestamps'),
    show_speakers: read('show_speakers'),
    show_comments: read('show_comments'),
    show_highlights: read('show_highlights'),
    transcription_ids: happyScribeApi.strings(read('transcription_ids')).join(', '),
    download_link: read('download_link'),
  };
}

function translationTask(value: unknown): Record<string, unknown> {
  const item = happyScribeApi.isRecord(value) ? value : {};
  const read = (key: string) => happyScribeApi.field({ item, key });
  return {
    id: item['id'] ?? null,
    state: item['state'] ?? null,
    failure_reason: read('failure_reason'),
    progress_percent: read('progress_percent'),
    target_language: read('target_language'),
    translated_transcription_id: read('translated_transcription_id'),
  };
}

function order(value: unknown): Record<string, unknown> {
  const item = happyScribeApi.isRecord(value) ? value : {};
  const read = (key: string) => happyScribeApi.field({ item, key });
  const details = happyScribeApi.isRecord(item['details']) ? item['details'] : {};
  const made = happyScribeApi.records(item['transcriptions']);
  const ingestions = happyScribeApi.records(item['ingestions']);
  const outputs = happyScribeApi.strings(read('outputs_ids'));
  const transcriptionIds = outputs.length > 0 ? outputs : made.flatMap((entry) => happyScribeApi.text(entry['uuid']) ?? []);
  return {
    id: item['id'] ?? null,
    state: item['state'] ?? null,
    folder_id: read('folder_id'),
    can_be_submitted: read('can_be_submitted'),
    failure_reason: read('failure_reason'),
    total_cents: details['total_cents'] ?? null,
    total_credits: details['total_credits'] ?? null,
    currency: details['currency'] ?? null,
    currency_symbol: details['currency_symbol'] ?? null,
    minimum_charge: details['minimum_charge'] ?? null,
    pricing_unit_name: details['pricing_unit_name'] ?? null,
    pricing_unit_total_count: details['pricing_unit_total_count'] ?? null,
    operations: happyScribeApi
      .records(item['operations'])
      .map((operation) =>
        [
          happyScribeApi.text(operation['name']),
          happyScribeApi.text(operation['type']),
          [happyScribeApi.text(operation['language']), happyScribeApi.text(operation['target_language'])].filter((part) => part !== undefined).join(' to '),
        ]
          .filter((part) => part !== undefined && part !== '')
          .join(' / ')
      )
      .join('; '),
    addons: happyScribeApi
      .records(item['addons'])
      .flatMap((addon) => happyScribeApi.text(addon['name']) ?? [])
      .join(', '),
    source_transcription_ids: happyScribeApi
      .records(item['inputs'])
      .flatMap((input) => happyScribeApi.text(input['transcription_id']) ?? [])
      .join(', '),
    transcription_id: transcriptionIds.at(0) ?? null,
    transcription_ids: transcriptionIds.join(', '),
    transcription_states: made.flatMap((entry) => happyScribeApi.text(entry['state']) ?? []).join(', '),
    estimated_at: made.flatMap((entry) => happyScribeApi.text(entry['estimated_at']) ?? []).at(0) ?? null,
    ingestion_states: ingestions.flatMap((entry) => happyScribeApi.text(entry['state']) ?? []).join(', '),
    ingestion_failure_messages: ingestions
      .flatMap((entry) => happyScribeApi.text(entry['failure_message']) ?? happyScribeApi.text(entry['failure_reason']) ?? [])
      .join('; '),
  };
}

function meeting(value: unknown): Record<string, unknown> {
  const item = happyScribeApi.isRecord(value) ? value : {};
  const read = (key: string) => happyScribeApi.field({ item, key });
  const invited = people(item['participants']);
  return {
    meeting_id: item['id'] ?? null,
    status: item['status'] ?? null,
    meeting_url: read('meeting_url'),
    join_at: read('join_at'),
    language: item['language'] ?? null,
    transcription_id: read('transcription_id'),
    summary: item['summary'] ?? null,
    failure_reason: item['reason'] ?? null,
    provider_failure_reason: read('provider_reason'),
    participant_names: invited.names,
    participant_emails: invited.emails,
    transcript_text: paragraphs(item['transcript'])
      .map((paragraph) => (paragraph.speaker === null ? paragraph.text : `${paragraph.speaker}: ${paragraph.text}`))
      .join('\n'),
    ...(happyScribeApi.isRecord(item['settings']) ? flatten({ value: item['settings'], prefix: 'settings_' }) : {}),
    ...(happyScribeApi.isRecord(item['metadata']) ? flatten({ value: item['metadata'], prefix: 'metadata_' }) : {}),
  };
}

function paragraphs(value: unknown): Paragraph[] {
  return happyScribeApi.records(value).map((paragraph) => {
    const words = (Array.isArray(paragraph['words']) ? paragraph['words'] : []).flatMap((word: unknown) =>
      happyScribeApi.isRecord(word) && typeof word['text'] === 'string' ? [word['text']] : []
    );
    const spaced = words.some((word) => /^\s|\s$/.test(word));
    return {
      speaker: happyScribeApi.text(paragraph['speaker']) ?? null,
      start_seconds: happyScribeApi.field({ item: paragraph, key: 'data_start' }),
      end_seconds: happyScribeApi.field({ item: paragraph, key: 'data_end' }),
      text: (spaced ? words.join('') : words.join(' ').replace(/ ([.,!?;:])/g, '$1')).trim(),
    };
  });
}

function people(value: unknown): { names: string; emails: string } {
  const listed = happyScribeApi.records(value);
  return {
    names: listed.flatMap((person) => happyScribeApi.text(person['name']) ?? []).join(', '),
    emails: listed.flatMap((person) => happyScribeApi.text(person['email']) ?? []).join(', '),
  };
}

function flatten({ value, prefix }: { value: Record<string, unknown>; prefix: string }): Record<string, unknown> {
  return Object.entries(value).reduce<Record<string, unknown>>(
    (flat, [key, item]) => ({
      ...flat,
      ...(happyScribeApi.isRecord(item)
        ? flatten({ value: item, prefix: `${prefix}${key}_` })
        : { [`${prefix}${key}`]: Array.isArray(item) && item.every((entry) => typeof entry !== 'object') ? item.join(', ') : item }),
    }),
    {}
  );
}

type Paragraph = { speaker: string | null; start_seconds: unknown; end_seconds: unknown; text: string };
