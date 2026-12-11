import {
  AuthenticationType,
  httpClient,
  HttpMethod,
  QueryParams,
} from '@activepieces/pieces-common';
import { OAuth2PropertyValue, Property } from '@activepieces/pieces-framework';
import { blockSurveyAuth } from './auth';

export const BLOCKSURVEY_API_URL = 'https://webservice.blocksurvey.io/activepieces';

type Option = { id: string; name: string };

/** Calls blocksurvey-api-function /activepieces/* with the connection's OAuth token. */
export async function blockSurveyRequest<T>(
  auth: OAuth2PropertyValue,
  method: HttpMethod,
  path: string,
  options: { body?: unknown; queryParams?: QueryParams } = {}
): Promise<T> {
  const response = await httpClient.sendRequest<T>({
    method,
    url: BLOCKSURVEY_API_URL + path,
    authentication: {
      type: AuthenticationType.BEARER_TOKEN,
      token: auth.access_token,
    },
    queryParams: options.queryParams,
    body: options.body,
  });
  return response.body;
}

export const workspaceDropdown = Property.Dropdown({
  auth: blockSurveyAuth,
  displayName: 'Workspace',
  description: 'The BlockSurvey workspace to use.',
  required: true,
  refreshers: [],
  options: async ({ auth }) => {
    if (!auth) {
      return { disabled: true, options: [], placeholder: 'Connect your BlockSurvey account first' };
    }
    const workspaces = await blockSurveyRequest<Option[]>(auth as OAuth2PropertyValue, HttpMethod.GET, '/workspaces');
    return {
      disabled: false,
      options: (workspaces || []).map((workspace) => ({ label: workspace.name, value: workspace.id })),
    };
  },
});

/** Dropdown that lists items of the selected workspace (surveys, contact lists). */
export const workspaceItemDropdown = (displayName: string, description: string, path: string) =>
  Property.Dropdown({
    auth: blockSurveyAuth,
    displayName,
    description,
    required: true,
    refreshers: ['workspaceId'],
    options: async ({ auth, workspaceId }) => {
      if (!auth || !workspaceId) {
        return { disabled: true, options: [], placeholder: 'Select a workspace first' };
      }
      const items = await blockSurveyRequest<Option[]>(auth as OAuth2PropertyValue, HttpMethod.GET, path, {
        queryParams: { teamId: workspaceId as string },
      });
      return {
        disabled: false,
        options: (items || []).map((item) => ({ label: item.name, value: item.id })),
      };
    },
  });

/**
 * Turns the BlockSurvey webhook payload into one flat object keyed by question title, the same
 * shape as the Zapier, Make and n8n triggers: { response_id, survey_id, survey_title,
 * submitted_at, "<Question>": answer, ... }. Repeated titles get " (2)", " (3)".
 */
export function flattenResponse(payload: Record<string, unknown>): Record<string, unknown> {
  const surveyResponse = (payload['survey_response'] || {}) as Record<string, unknown>;
  const definition = (surveyResponse['definition'] || {}) as Record<string, unknown>;
  const answers = (surveyResponse['answers'] || {}) as Record<string, unknown>;
  const fields = (definition['fields'] || []) as Array<{ id: string; title?: string }>;

  const item: Record<string, unknown> = {
    response_id: payload['event_id'],
    survey_id: definition['id'],
    survey_title: definition['title'],
    submitted_at: answers['submitted_at'] ?? null,
  };

  fields.forEach((field) => {
    if (!field || !field.id || field.id === 'submitted_at') {
      return;
    }
    const baseKey = (field.title || field.id).trim() || field.id;
    let key = baseKey;
    let suffix = 2;
    while (Object.prototype.hasOwnProperty.call(item, key)) {
      key = `${baseKey} (${suffix++})`;
    }
    item[key] = answers[field.id] ?? null;
  });

  item['answers_by_question_id'] = answers;
  return item;
}
