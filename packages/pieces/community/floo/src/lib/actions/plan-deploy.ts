import { createAction, Property } from '@activepieces/pieces-framework';
import { flooAuth } from '../auth';
import { buildToolArguments, callFlooTool } from '../common';

export const flooPlanDeployAction = createAction({
  auth: flooAuth,
  name: 'plan_deploy',
  classification: 'SEARCH',
  displayName: 'Plan Deploy',
  description: 'Plan where an app deploys from and get the next step',
  audience: 'both',
  aiMetadata: {
    description:
      'Plans a deploy for a Floo app, using the plan_deploy tool on the Floo MCP server. It decides where the app code lives (a GitHub repository, or hosted by Floo) and returns the next call to make. It creates nothing. Read-only and idempotent.',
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
      toolName: 'plan_deploy',
      toolArguments: buildToolArguments({ app_id }),
    });
  },
});
