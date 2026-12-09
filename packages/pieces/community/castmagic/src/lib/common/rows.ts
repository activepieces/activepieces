import { castmagicApi } from './client';

export const castmagicRows = { recording, importJob, output, utterances, unwrap };

function recording(value: unknown): Record<string, unknown> {
  const item = castmagicApi.isRecord(value) ? value : {};
  const space = castmagicApi.isRecord(item['space']) ? item['space'] : {};
  const rss = castmagicApi.isRecord(item['rss']) ? item['rss'] : {};
  const media = castmagicApi.isRecord(item['media']) ? item['media'] : {};
  const labels = Array.isArray(item['labels']) ? item['labels'] : [];
  return {
    id: item['id'] ?? null,
    title: item['title'] ?? null,
    space_id: space['id'] ?? null,
    space_name: space['name'] ?? null,
    created_at: item['created_at'] ?? null,
    published_at: item['published_at'] ?? null,
    source_published_at: item['source_published_at'] ?? null,
    language: item['language'] ?? null,
    transcript_status: item['transcript_status'] ?? null,
    has_transcript: item['has_transcript'] ?? null,
    duration_minutes: item['duration_minutes'] ?? null,
    number: item['number'] ?? null,
    episode_number: item['episode_number'] ?? null,
    episode_suffix: item['episode_suffix'] ?? null,
    season_number: item['season_number'] ?? null,
    labels: castmagicApi.strings(labels.map((label) => (castmagicApi.isRecord(label) ? label['name'] : label))).join(', '),
    rss_guid: rss['guid'] ?? null,
    rss_published_at: rss['published_at'] ?? null,
    rss_episode_number: rss['episode_number'] ?? null,
    ...Object.entries(media).reduce<Record<string, unknown>>(
      (flat, [key, value]) => (typeof value === 'object' && value !== null ? flat : { ...flat, [`media_${key}`]: value }),
      {}
    ),
  };
}

function importJob(value: unknown): Record<string, unknown> {
  const item = castmagicApi.isRecord(value) ? value : {};
  return {
    import_id: item['import_id'] ?? null,
    status: item['status'] ?? null,
    source: item['source'] ?? null,
    url: item['url'] ?? null,
    title: item['title'] ?? null,
    progress: item['progress'] ?? null,
    error: item['error'] ?? null,
    recording_id: item['recording_id'] ?? null,
  };
}

function output({ value, recordingId }: { value: unknown; recordingId?: unknown }): Record<string, unknown> {
  const item = castmagicApi.isRecord(value) ? value : {};
  return {
    id: item['id'] ?? null,
    type: item['type'] ?? null,
    status: item['status'] ?? null,
    created_at: item['created_at'] ?? null,
    text: item['text'] ?? null,
    recording_id: item['recording_id'] ?? recordingId ?? null,
  };
}

function utterances(value: unknown): { rows: Record<string, unknown>[]; text: string } {
  const rows = castmagicApi.records(value).map((item) => ({
    speaker: item['speaker'] ?? null,
    start_ms: item['start'] ?? null,
    end_ms: item['end'] ?? null,
    text: item['text'] ?? null,
    confidence: item['confidence'] ?? null,
  }));
  return { rows, text: rows.flatMap((row) => castmagicApi.text(row.text) ?? []).join('\n') };
}

function unwrap({ body, key }: { body: unknown; key: string }): unknown {
  return castmagicApi.isRecord(body) ? body[key] : undefined;
}
