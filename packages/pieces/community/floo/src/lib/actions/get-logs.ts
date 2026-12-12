import { createAction, Property } from '@activepieces/pieces-framework';
import { flooAuth } from '../auth';
import { buildToolArguments, callFlooTool } from '../common';

export const flooGetLogsAction = createAction({
  auth: flooAuth,
  name: 'get_logs',
  classification: 'SEARCH',
  displayName: 'Get Logs',
  description: 'Get the runtime logs of a Floo app',
  audience: 'both',
  aiMetadata: {
    description:
      'Returns the runtime logs of a Floo app, using the get_logs tool on the Floo MCP server. Use it to diagnose a failed deploy or a misbehaving app. Read-only and idempotent.',
    idempotent: true,
  },
  props: {
    app_id: Property.ShortText({
      displayName: 'App ID',
      description: 'The Floo app ID. Get it from List Apps.',
      required: true,
    }),
  },
  async run(context) {
    const { app_id } = context.propsValue;

    return await callFlooTool({
      apiKey: context.auth.secret_text,
      toolName: 'get_logs',
      toolArguments: buildToolArguments({ app_id }),
    });
  },
});
