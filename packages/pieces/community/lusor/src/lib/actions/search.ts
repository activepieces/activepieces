import { createAction, Property } from '@activepieces/pieces-framework';
import { lusorAuth } from '../common/auth';
import { LusorClient } from '../common/client';
import {
  baseUrlProp,
  deviceProp,
  timeoutSecondsProp,
  waitProp,
  workspaceIdProp,
} from '../common/props';

export const searchAction = createAction({
  auth: lusorAuth,
  name: 'search',
  displayName: 'Search Mobile Videos',
  description:
    'Search videos inside TikTok, Instagram, or YouTube on a real phone and extract captions, transcripts, or answers.',
  props: {
    query: Property.ShortText({
      displayName: 'Query',
      description: 'Search query to run inside the mobile app.',
      required: true,
    }),
    app: Property.StaticDropdown({
      displayName: 'App',
      description: 'Target mobile video app.',
      required: true,
      options: {
        options: [
          { label: 'TikTok', value: 'tiktok' },
          { label: 'Instagram', value: 'instagram' },
          { label: 'YouTube', value: 'youtube' },
        ],
      },
    }),
    limit: Property.Number({
      displayName: 'Limit',
      description: 'Maximum number of videos to inspect.',
      required: false,
    }),
    format: Property.Json({
      displayName: 'Format',
      description: 'Optional output format string or object.',
      required: false,
    }),
    maxSecondsPerVideo: Property.Number({
      displayName: 'Max Seconds Per Video',
      description: 'Maximum seconds to watch each video.',
      required: false,
    }),
    captureCaptions: Property.Checkbox({
      displayName: 'Capture Captions',
      description: 'Expand captions while reading each video.',
      required: false,
    }),
    read: Property.StaticDropdown({
      displayName: 'Read Mode',
      description: 'How Lusor reads the screen. Defaults to hybrid.',
      required: false,
      options: {
        options: [
          { label: 'Hybrid (default)', value: 'hybrid' },
          { label: 'Screen (beta)', value: 'screen' },
        ],
      },
    }),
    device: deviceProp(),
    workspaceId: workspaceIdProp(),
    wait: waitProp('Poll until the search reaches a terminal status.'),
    timeoutSeconds: timeoutSecondsProp(),
    baseUrl: baseUrlProp(),
  },
  async run(context) {
    const props = context.propsValue;
    const payload: Record<string, unknown> = {
      query: props.query,
      app: props.app,
    };
    if (props.limit !== undefined) payload['limit'] = props.limit;
    if (props.format !== undefined) payload['format'] = props.format;
    if (props.maxSecondsPerVideo !== undefined) {
      payload['maxSecondsPerVideo'] = props.maxSecondsPerVideo;
    }
    if (props.captureCaptions !== undefined) {
      payload['captureCaptions'] = props.captureCaptions;
    }
    if (props.read) payload['read'] = props.read;
    if (props.device) payload['device'] = props.device;
    if (props.workspaceId) payload['workspaceId'] = props.workspaceId;

    const client = new LusorClient({
      apiKey: context.auth.secret_text,
      baseUrl: props.baseUrl,
    });
    return client.search(payload, {
      wait: props.wait ?? true,
      timeoutSeconds: props.timeoutSeconds,
      workspaceId: props.workspaceId,
    });
  },
});
