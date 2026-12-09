import { createAction, Property } from '@activepieces/pieces-framework';
import { flooAuth } from '../auth';
import { buildToolArguments, callFlooTool } from '../common';

export const flooCreateAppAction = createAction({
  auth: flooAuth,
  name: 'create_app',
  classification: 'WRITE',
  displayName: 'Create App',
  description: 'Create a new app on Floo',
  audience: 'both',
  aiMetadata: {
    description:
      'Creates a new app on Floo, using the create_app tool on the Floo MCP server. The app is created from a GitHub repository when a repository is given, or with code hosted by Floo otherwise; a Floo-hosted app starts its first deploy at once. Not idempotent: each call creates a separate app.',
    idempotent: false,
  },
  props: {
    name: Property.ShortText({
      displayName: 'App Name',
      description: 'Name for the new app.',
      required: true,
    }),
    org_id: Property.ShortText({
      displayName: 'Org ID',
      description: 'The Floo organization ID. Get it from List Orgs.',
      required: false,
    }),
    github_repo: Property.ShortText({
      displayName: 'GitHub Repository',
      description:
        'Optional GitHub repository (owner/name) to deploy the app from. Leave empty for an app with code hosted by Floo.',
      required: false,
    }),
  },
  async run(context) {
    const { name, org_id, github_repo } = context.propsValue;

    return await callFlooTool({
      apiKey: context.auth.secret_text,
      toolName: 'create_app',
      toolArguments: buildToolArguments({ name, org_id, github_repo }),
    });
  },
});
