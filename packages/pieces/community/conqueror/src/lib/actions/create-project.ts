import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { conquerorAuth } from '../auth';
import { conquerorCommon, ConquerorProject } from '../common';

export const createProjectAction = createAction({
  auth: conquerorAuth,
  name: 'create_project',
  classification: 'WRITE',
  displayName: 'Create Project',
  description: 'Creates a project in your Conqueror workspace.',
  audience: 'both',
  aiMetadata: {
    description:
      'Creates a new Conqueror project, optionally with a root domain and a default market. Use it when the workspace has no project for the site yet; list projects first to avoid duplicates. Each call creates a new project, so retries duplicate.',
    idempotent: false,
  },
  props: {
    name: Property.ShortText({
      displayName: 'Name',
      description: 'Project name, 1 to 120 characters, e.g. "Acme blog".',
      required: true,
    }),
    domain: Property.ShortText({
      displayName: 'Domain',
      description:
        'Root domain of the site without https:// or a path, e.g. "example.com". It becomes the default target for domain and backlink lookups.',
      required: false,
    }),
    locationCode: Property.Number({
      displayName: 'Location Code',
      description:
        "DataForSEO location code of the project's default market, e.g. 2840 for the United States. Leave empty to use the workspace default.",
      required: false,
    }),
    languageCode: Property.ShortText({
      displayName: 'Language Code',
      description:
        "Language code of the default market, e.g. 'en'. Requires a Location Code; leave empty to use that location's main language.",
      required: false,
    }),
  },
  async run(context) {
    const { name, domain, locationCode, languageCode } = context.propsValue;
    const response = await conquerorCommon.apiCall<{
      project: ConquerorProject;
    }>({
      auth: context.auth,
      method: HttpMethod.POST,
      path: '/projects',
      body: conquerorCommon.compact({
        name,
        domain,
        locationCode,
        languageCode,
      }),
    });
    const project = response.project;
    return {
      id: project.id,
      name: project.name,
      domain: project.domain ?? null,
      location_code: project.locationCode,
      language_code: project.languageCode,
      url: project.url,
    };
  },
});
