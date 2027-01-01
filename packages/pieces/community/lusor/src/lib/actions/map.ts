import { createAction, Property } from '@activepieces/pieces-framework';
import { lusorAuth } from '../common/auth';
import { LusorClient } from '../common/client';
import { baseUrlProp, deviceProp, workspaceIdProp } from '../common/props';

export const mapAction = createAction({
  auth: lusorAuth,
  name: 'map',
  displayName: 'Map App Screens',
  description:
    'List known app:// screen addresses from the Lusor app index synchronously without touching a phone.',
  props: {
    url: Property.ShortText({
      displayName: 'App Address',
      description: 'Base app:// address (for example app://settings).',
      required: true,
    }),
    search: Property.ShortText({
      displayName: 'Search Filter',
      description: 'Optional text filter for matching screen paths.',
      required: false,
    }),
    limit: Property.Number({
      displayName: 'Limit',
      description: 'Maximum number of screen addresses to return.',
      required: false,
    }),
    device: deviceProp('Optional phone used to scope platform app maps.'),
    workspaceId: workspaceIdProp(),
    baseUrl: baseUrlProp(),
  },
  async run(context) {
    const props = context.propsValue;
    const payload: Record<string, unknown> = { url: props.url };
    if (props.search) payload['search'] = props.search;
    if (props.limit !== undefined) payload['limit'] = props.limit;
    if (props.device) payload['device'] = props.device;
    if (props.workspaceId) payload['workspaceId'] = props.workspaceId;

    const client = new LusorClient({
      apiKey: context.auth.secret_text,
      baseUrl: props.baseUrl,
    });
    return client.map(payload);
  },
});
