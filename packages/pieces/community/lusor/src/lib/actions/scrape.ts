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

export const scrapeAction = createAction({
  auth: lusorAuth,
  name: 'scrape',
  displayName: 'Scrape Screen',
  description:
    'Open an app:// screen or web URL on a real phone and extract Markdown, JSON, screenshots, or video data.',
  props: {
    url: Property.ShortText({
      displayName: 'URL or App Address',
      description:
        'Target app:// screen address (for example app://settings/general/about) or HTTPS URL.',
      required: true,
    }),
    app: Property.ShortText({
      displayName: 'App',
      description: 'Optional app name, package ID, or bundle ID.',
      required: false,
    }),
    formats: Property.Json({
      displayName: 'Formats',
      description:
        'Optional array of output formats such as ["markdown"], ["screenshot"], or [{"type": "json", "schema": {...}}].',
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
    freshLaunch: Property.Checkbox({
      displayName: 'Fresh Launch',
      description: 'Restart the app before opening the address.',
      required: false,
    }),
    maxScreens: Property.Number({
      displayName: 'Max Screens',
      description: 'Maximum number of scrolled screens to read.',
      required: false,
    }),
    device: deviceProp(),
    workspaceId: workspaceIdProp(),
    wait: waitProp('Poll until the scrape reaches a terminal status.'),
    timeoutSeconds: timeoutSecondsProp(),
    baseUrl: baseUrlProp(),
  },
  async run(context) {
    const props = context.propsValue;
    const payload: Record<string, unknown> = { url: props.url };
    if (props.app) payload['app'] = props.app;
    if (props.formats !== undefined) payload['formats'] = props.formats;
    if (props.read) payload['read'] = props.read;
    if (props.freshLaunch !== undefined) {
      payload['freshLaunch'] = props.freshLaunch;
    }
    if (props.maxScreens !== undefined) payload['maxScreens'] = props.maxScreens;
    if (props.device) payload['device'] = props.device;
    if (props.workspaceId) payload['workspaceId'] = props.workspaceId;

    const client = new LusorClient({
      apiKey: context.auth.secret_text,
      baseUrl: props.baseUrl,
    });
    return client.scrape(payload, {
      wait: props.wait ?? true,
      timeoutSeconds: props.timeoutSeconds,
      workspaceId: props.workspaceId,
    });
  },
});
