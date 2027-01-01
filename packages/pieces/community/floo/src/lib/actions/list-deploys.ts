import { createAction, Property } from '@activepieces/pieces-framework';
import { flooAuth } from '../auth';
import { buildToolArguments, callFlooTool } from '../common';

export const flooListDeploysAction = createAction({
  auth: flooAuth,
  name: 'list_deploys',
  classification: 'SEARCH',
  displayName: 'List Deploys',
  description: 'List the deploys of a Floo app',
  audience: 'both',
  aiMetadata: {
    description:
      'Lists the deploys of a Floo app, using the list_deploys tool on the Floo MCP server. Use it to check whether a deploy is live or failed before taking the next step. Read-only and idempotent.',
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
      toolName: 'list_deploys',
      toolArguments: buildToolArguments({ app_id }),
    });
  },
});
