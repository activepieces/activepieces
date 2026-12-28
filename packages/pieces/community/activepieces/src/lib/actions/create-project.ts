import { createAction, Property } from '@activepieces/pieces-framework';
import {
  AuthenticationType,
  httpClient,
  HttpMethod,
} from '@activepieces/pieces-common';
import { activePieceAuth } from '../auth';

export const createProject = createAction({
  name: 'create_project',
  classification: 'WRITE',
  auth: activePieceAuth,
  displayName: 'Create Project',
  description: 'Creates a new project on your platform.',
  audience: 'both',
  aiMetadata: {
    description:
      'Create a new project on an Activepieces platform (requires a platform-edition API key). Use when provisioning a fresh project workspace; the only input is its display name. Not idempotent — each call creates a separate project even with the same name.',
    idempotent: false,
  },
  props: {
    display_name: Property.ShortText({
      displayName: 'Project Name',
      description: "Shown in the project list. Can't contain . or /.",
      placeholder: 'Marketing Team',
      required: true,
    }),
  },
  async run({ propsValue, auth }) {
    const response = await httpClient.sendRequest<string[]>({
      method: HttpMethod.POST,
      url: `${auth.props.baseApiUrl}/projects`,
      authentication: {
        type: AuthenticationType.BEARER_TOKEN,
        token: auth.props.apiKey,
      },
      body: {
        displayName: propsValue['display_name'],
      },
    });

    return response.body;
  },
});
