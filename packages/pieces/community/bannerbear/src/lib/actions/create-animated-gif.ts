import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { bannerbearAuth } from '../auth';
import { bannerbearClient } from '../common/client';
import { bannerbearProps } from '../common/props';
import { bannerbearOutputSchemas } from '../output-schemas';

export const createAnimatedGifAction = createAction({
  auth: bannerbearAuth,
  name: 'create_animated_gif',
  classification: 'WRITE',
  displayName: 'Create Animated GIF',
  description: 'Render an animated GIF from frames (V2 API keys only).',
  audience: 'both',
  aiMetadata: {
    description:
      'Render an animated GIF from a Bannerbear template where each frame is its own list of layer modifications. Only works with V2 API keys. Each call starts a new render and uses credits.',
    idempotent: false,
  },
  outputSchema: bannerbearOutputSchemas['animatedGif'],
  propertyGroups: [
    {
      key: 'template',
      display: 'section',
      label: 'Template',
      icon: 'file',
      props: ['key_note', 'template_uid'],
    },
    {
      key: 'frames',
      display: 'section',
      label: 'Frames',
      icon: 'sliders',
      props: ['frames', 'fps', 'loop'],
    },
    {
      key: 'output',
      display: 'section',
      label: 'Output',
      icon: 'file',
      props: ['wait_for_completion'],
    },
  ],
  props: {
    key_note: bannerbearProps.v2KeyNote,
    template_uid: bannerbearProps.templateUid,
    frames: Property.Json({
      displayName: 'Frames',
      description: 'One list of layer changes per frame, up to 30 frames.',
      required: true,
      defaultValue: [[{ name: 'title', text: 'Frame 1' }], [{ name: 'title', text: 'Frame 2' }]],
    }),
    fps: Property.Number({
      displayName: 'Frames per Second',
      description: 'How many frames play each second. Empty: 1.',
      required: false,
    }),
    loop: Property.Checkbox({
      displayName: 'Loop',
      description: 'Play the GIF again and again.',
      required: false,
      defaultValue: true,
    }),
    metadata: Property.ShortText({
      displayName: 'Metadata',
      description: 'Any text to store with the GIF.',
      required: false,
      advanced: true,
    }),
    wait_for_completion: bannerbearProps.waitForCompletion,
  },
  async run({ auth, propsValue }) {
    const apiKey = auth.secret_text;
    bannerbearClient.requireVersion({ apiKey, version: 'v2', feature: 'Create Animated GIF' });
    const template = propsValue.template_uid.trim();
    if (template === '') throw new Error('Template ID is required.');
    const rawFrames = parseFrames(propsValue.frames);
    if (!Array.isArray(rawFrames) || rawFrames.length === 0) {
      throw new Error('Frames must be a non-empty JSON array of frames.');
    }
    const frames = rawFrames.map((frame) => bannerbearClient.parseModificationsJson(frame));
    const body: Record<string, unknown> = { template, frames };
    if (propsValue.fps !== undefined && propsValue.fps !== null) {
      const fps = Number(propsValue.fps);
      if (!Number.isFinite(fps) || fps <= 0) {
        throw new Error('Frames per Second must be a positive number.');
      }
      body['fps'] = fps;
    }
    if (propsValue.loop !== undefined) body['loop'] = propsValue.loop;
    if (propsValue.metadata) body['metadata'] = propsValue.metadata;
    const created = await bannerbearClient.request<RawGif>({
      apiKey,
      method: HttpMethod.POST,
      path: '/animated_gifs',
      body,
    });
    const { record, timedOut } = await bannerbearClient.waitFor({
      initial: created,
      wait: propsValue.wait_for_completion !== false,
      doneStatuses: bannerbearClient.IMAGE_DONE_STATUSES,
      failedStatuses: bannerbearClient.IMAGE_FAILED_STATUSES,
      fetchLatest: () =>
        bannerbearClient.request<RawGif>({
          apiKey,
          method: HttpMethod.GET,
          path: `/animated_gifs/${encodeURIComponent(created.uid)}`,
        }),
    });
    bannerbearClient.throwIfFailed({ status: record.status, uid: record.uid });
    return {
      uid: record.uid,
      status: record.status ?? null,
      template_uid: bannerbearClient.readTemplateUid(record.template) ?? template,
      image_url: record.image_url ?? null,
      fps: record.fps ?? null,
      metadata: record.metadata ?? null,
      self: record.self ?? null,
      created_at: record.created_at ?? null,
      timed_out: timedOut,
    };
  },
});

function parseFrames(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    throw new Error('Frames is not valid JSON.');
  }
}

type RawGif = {
  uid: string;
  status?: string | null;
  template?: unknown;
  image_url?: string | null;
  fps?: number | null;
  metadata?: string | null;
  self?: string | null;
  created_at?: string | null;
};
