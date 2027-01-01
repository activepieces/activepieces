import { createAction, Property } from '@activepieces/pieces-framework';
import { flooAuth } from '../auth';
import { buildToolArguments, callFlooTool } from '../common';

export const flooSetEnvVarAction = createAction({
  auth: flooAuth,
  name: 'set_env_var',
  classification: 'WRITE',
  displayName: 'Set Environment Variable',
  description: 'Set an environment variable or secret on a Floo app',
  audience: 'both',
  aiMetadata: {
    description:
      'Sets an environment variable or secret on a Floo app, using the set_env_var tool on the Floo MCP server, keyed by the variable name. Idempotent: repeating with the same key and value yields the same stored variable.',
    idempotent: true,
  },
  props: {
    app_id: Property.ShortText({
      displayName: 'App ID',
      description: 'The Floo app ID. Get it from List Apps.',
      required: true,
    }),
    key: Property.ShortText({
      displayName: 'Key',
      description: 'Environment variable key.',
      required: true,
    }),
    value: Property.LongText({
      displayName: 'Value',
      description: 'Environment variable value.',
      required: true,
    }),
  },
  async run(context) {
    const { app_id, key, value } = context.propsValue;

    return await callFlooTool({
      apiKey: context.auth.secret_text,
      toolName: 'set_env_var',
      toolArguments: buildToolArguments({ app_id, key, value }),
    });
  },
});
