import { createAction } from '@activepieces/pieces-framework';
import { flooAuth } from '../auth';
import { callFlooTool } from '../common';

export const flooListOrgsAction = createAction({
  auth: flooAuth,
  name: 'list_orgs',
  classification: 'SEARCH',
  displayName: 'List Orgs',
  description: 'List the Floo organizations the API key can access',
  audience: 'both',
  aiMetadata: {
    description:
      'Lists the Floo organizations (orgs) the connected API key belongs to, using the list_orgs tool on the Floo MCP server. Use it to discover org IDs before listing or creating apps. Read-only and idempotent.',
    idempotent: true,
  },
  props: {},
  async run(context) {
    return await callFlooTool({
      apiKey: context.auth.secret_text,
      toolName: 'list_orgs',
      toolArguments: {},
    });
  },
});
