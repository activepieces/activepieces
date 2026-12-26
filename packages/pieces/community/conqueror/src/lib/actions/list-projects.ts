import { HttpMethod } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { conquerorAuth } from '../auth';
import { conquerorCommon, ConquerorProject } from '../common';

export const listProjectsAction = createAction({
  auth: conquerorAuth,
  name: 'list_projects',
  classification: 'SEARCH',
  displayName: 'List Projects',
  description: 'Lists every project in your Conqueror workspace.',
  audience: 'both',
  aiMetadata: {
    description:
      'Lists all Conqueror projects in the connected workspace with their id, name, domain and default market (location and language codes). Use it to find the project id the other Conqueror actions need. Free read, safe to retry.',
    idempotent: true,
  },
  props: {},
  async run(context) {
    const response = await conquerorCommon.apiCall<{
      projects: ConquerorProject[];
    }>({
      auth: context.auth,
      method: HttpMethod.GET,
      path: '/projects',
    });
    return response.projects.map((project) => ({
      id: project.id,
      name: project.name,
      domain: project.domain ?? null,
      location_code: project.locationCode,
      language_code: project.languageCode,
      url: project.url,
    }));
  },
});
