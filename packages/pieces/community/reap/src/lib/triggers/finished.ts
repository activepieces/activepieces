import { DedupeStrategy, Polling, pollingHelper } from '@activepieces/pieces-common';
import {
  AppConnectionValueForAuthProperty,
  createTrigger,
  Property,
  StaticPropsValue,
  Store,
  TriggerStrategy,
} from '@activepieces/pieces-framework';
import { reapAuth } from '../auth';
import { ReapApiError, reapApi } from '../common/client';

const projectProps = {
  projectType: Property.StaticDropdown({
    displayName: 'Project Type',
    description: 'Leave empty for projects of every type.',
    required: false,
    options: {
      options: [
        { label: 'Clips', value: 'clipping' },
        { label: 'Captions', value: 'captions' },
        { label: 'Reframe', value: 'reframe' },
        { label: 'Dubbing', value: 'dubbing' },
        { label: 'Transcription', value: 'transcription' },
      ],
    },
  }),
  includeFailed: Property.Checkbox({
    displayName: 'Also Fire When a Project Fails',
    description:
      'Also start the flow for a project that ended without a result: failed, invalid video, expired or cancelled. The field Is Successful tells the two apart.',
    required: false,
    defaultValue: false,
  }),
};

export const reapTriggers = [projectFinishedTrigger(), newClipTrigger()];

function projectFinishedTrigger() {
  return createTrigger({
    auth: reapAuth,
    name: 'project_finished',
    classification: 'READ',
    displayName: 'Project Finished',
    description: 'Triggers when Reap has finished a project, for example when your clips are ready',
    aiMetadata: {
      description:
        'Fires once per Reap project when it reaches the status completed, and optionally when it ends without a result. Reap is checked every few minutes, so it fires shortly after the project finishes. One payload is one project with its settings and result links; read its clips with Get Project Clips.',
    },
    type: TriggerStrategy.POLLING,
    props: projectProps,
    sampleData: reapApi.project(sampleProject()),
    async test(context) {
      return pollingHelper.test(projectPolling, context);
    },
    async onEnable(context) {
      await pollingHelper.onEnable(projectPolling, context);
    },
    async onDisable(context) {
      await pollingHelper.onDisable(projectPolling, context);
    },
    async run(context) {
      return onlyNew({ store: context.store, rows: await pollingHelper.poll(projectPolling, context), key: 'id' });
    },
  });
}

function newClipTrigger() {
  return createTrigger({
    auth: reapAuth,
    name: 'new_clip',
    classification: 'READ',
    displayName: 'New Clip',
    description: 'Triggers once for every clip of a Create Clips project when the project is finished',
    aiMetadata: {
      description:
        'Fires once per clip when a Reap clipping project reaches the status completed, so a flow can handle each clip without a loop. Reap is checked every few minutes. One payload is one clip with its title, caption, download link and virality score, plus the title of its project.',
    },
    type: TriggerStrategy.POLLING,
    props: {},
    sampleData: clipRow({ clip: sampleClip(), project: sampleProject() }),
    async test(context) {
      const [latest] = await finishedProjects({ apiKey: context.auth.secret_text, projectType: 'clipping', includeFailed: false });
      return latest === undefined ? [] : (await clipItems({ apiKey: context.auth.secret_text, project: latest })).slice(0, 5).map((item) => item.data);
    },
    async onEnable(context) {
      await pollingHelper.onEnable(clipPolling, context);
    },
    async onDisable(context) {
      await pollingHelper.onDisable(clipPolling, context);
    },
    async run(context) {
      return onlyNew({ store: context.store, rows: await pollingHelper.poll(clipPolling, context), key: 'project_id' });
    },
  });
}

async function finishedProjects({
  apiKey,
  projectType,
  includeFailed,
}: {
  apiKey: string;
  projectType: string | undefined;
  includeFailed: boolean;
}): Promise<Record<string, unknown>[]> {
  const projects = await reapApi.list({
    apiKey,
    path: '/get-all-projects',
    key: 'projects',
    query: { sortBy: 'updatedAt', sortOrder: 'desc', projectType },
    limit: PROJECTS_PER_POLL,
  });
  return projects.filter((project) => {
    const { is_finished: isFinished, is_successful: isSuccessful } = reapApi.outcome(project['status']);
    return includeFailed ? isFinished : isSuccessful;
  });
}

async function clipItems({ apiKey, project }: { apiKey: string; project: Record<string, unknown> }): Promise<{ epochMilliSeconds: number; data: Record<string, unknown> }[]> {
  const clips = await reapApi
    .list({ apiKey, path: '/get-project-clips', key: 'clips', query: { projectId: reapApi.text(project['id']) }, limit: CLIPS_PER_PROJECT })
    .catch((error: unknown) => {
      if (error instanceof ReapApiError && error.status === 404) {
        return [];
      }
      throw error;
    });
  return clips.map((clip) => ({ epochMilliSeconds: reapApi.millis(project['updatedAt']), data: clipRow({ clip, project }) }));
}

function clipRow({ clip, project }: { clip: Record<string, unknown>; project: Record<string, unknown> }): Record<string, unknown> {
  return { ...reapApi.clip(clip), project_title: reapApi.text(project['title']) ?? null };
}

async function onlyNew({ store, rows, key }: { store: Store; rows: unknown[]; key: string }): Promise<Record<string, unknown>[]> {
  const fired = reapApi.strings(await store.get(FIRED_KEY));
  const fresh = reapApi.records(rows).filter((row) => !fired.includes(String(row[key])));
  const ids = [...new Set(fresh.map((row) => String(row[key])))];
  if (ids.length > 0) {
    await store.put(FIRED_KEY, [...ids, ...fired].slice(0, MAX_REMEMBERED));
  }
  return fresh;
}

function sampleProject(): Record<string, unknown> {
  return {
    id: '65f1a2b3c4d5e6f7a8b9c0d2',
    title: 'Founder interview',
    status: 'completed',
    projectType: 'clipping',
    source: 'Youtube',
    thumbnail: 'https://cdn.reap.video/thumbnails/65f1a2b3c4d5e6f7a8b9c0d2.jpg',
    billedDuration: 30,
    genre: 'talking',
    topics: ['product launch', 'customer stories'],
    clipDurations: [[30, 60]],
    selectedStart: 0,
    selectedEnd: null,
    exportResolution: 1080,
    exportOrientation: 'portrait',
    captionsPreset: 'system_beasty',
    enableCaptions: true,
    enableEmojis: true,
    enableHighlights: true,
    language: 'en',
    dubbingLanguage: null,
    translateTranscription: false,
    translationLanguages: [],
    transcriptionScript: 'native',
    metadata: { duration: 1800.5, width: 1920, height: 1080, fps: 30, size: 450000000 },
    urls: {
      videoFile: 'https://storage.reap.video/studios/65cf/videos/65f1/video.mp4',
      audioFile: 'https://storage.reap.video/studios/65cf/videos/65f1/audio.mp3',
      transcription: 'https://storage.reap.video/studios/65cf/videos/65f1/transcription.json',
    },
    createdAt: 1710000000,
    updatedAt: 1710001800,
  };
}

function sampleClip(): Record<string, unknown> {
  return {
    id: '65f1a2b3c4d5e6f7a8b9c0d4',
    projectId: '65f1a2b3c4d5e6f7a8b9c0d2',
    status: 'completed',
    title: 'Why we started the company',
    hook: null,
    caption: 'The moment that made us quit our jobs and build this.',
    topic: 'Founding story',
    clipUrl: 'https://cdn.reap.video/clips/65f1a2b3c4d5e6f7a8b9c0d4.mp4',
    duration: 30.6,
    startTime: 45.2,
    endTime: 75.8,
    segments: null,
    viralityScore: 8.7,
    exportCount: 0,
    language: 'en',
    translateTranscription: false,
    translationLanguages: [],
    transcriptionScript: 'native',
    exportResolution: 1080,
    exportOrientation: 'portrait',
    captionsPreset: 'system_beasty',
    enableCaptions: true,
    enableEmojis: true,
    enableHighlights: true,
    metadata: { duration: 30.6, width: 1080, height: 1920, fps: 30, size: 25000000 },
    createdAt: 1710001800,
    updatedAt: 1710001800,
  };
}

const projectPolling: Polling<ReapAuthValue, StaticPropsValue<typeof projectProps>> = {
  strategy: DedupeStrategy.TIMEBASED,
  items: async ({ auth, propsValue }) => {
    const projects = await finishedProjects({
      apiKey: auth.secret_text,
      projectType: propsValue.projectType ?? undefined,
      includeFailed: propsValue.includeFailed === true,
    });
    return projects.map((project) => ({ epochMilliSeconds: reapApi.millis(project['updatedAt']), data: reapApi.project(project) }));
  },
};

const clipPolling: Polling<ReapAuthValue, Record<string, never>> = {
  strategy: DedupeStrategy.TIMEBASED,
  items: async ({ auth, lastFetchEpochMS }) => {
    const projects = await finishedProjects({ apiKey: auth.secret_text, projectType: 'clipping', includeFailed: false });
    const items: { epochMilliSeconds: number; data: Record<string, unknown> }[] = [];
    for (const project of projects.filter((item) => reapApi.millis(item['updatedAt']) > lastFetchEpochMS)) {
      items.push(...(await clipItems({ apiKey: auth.secret_text, project })));
    }
    return items;
  },
};

const FIRED_KEY = 'reap_fired_projects';
const MAX_REMEMBERED = 500;
const PROJECTS_PER_POLL = 100;
const CLIPS_PER_PROJECT = 100;

type ReapAuthValue = AppConnectionValueForAuthProperty<typeof reapAuth>;
