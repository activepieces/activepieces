import { createAction, Property } from '@activepieces/pieces-framework';
import { flooAuth } from '../auth';
import { buildToolArguments, callFlooTool } from '../common';

export const flooListAppsAction = createAction({
  auth: flooAuth,
  name: 'list_apps',
  classification: 'SEARCH',
  displayName: 'List Apps',
  description: 'List the apps in a Floo organization',
  audience: 'both',
  aiMetadata: {
    description:
      'Lists the apps in one Floo organization, using the list_apps tool on the Floo MCP server. Provide the org ID from List Orgs to scope the result. Use it to discover app IDs before planning a deploy, reading logs, or setting environment variables. Read-only and idempotent.',
    idempotent: true,
  },
  props: {
    org_id: Property.ShortText({
      displayName: 'Org ID',
      description: 'The Floo organization ID. Get it from List Orgs.',
      required: false,
    }),
  },
  async run(context) {
    const { org_id } = context.propsValue;

    return await callFlooTool({
      apiKey: context.auth.secret_text,
      toolName: 'list_apps',
      toolArguments: buildToolArguments({ org_id }),
    });
  },
});
