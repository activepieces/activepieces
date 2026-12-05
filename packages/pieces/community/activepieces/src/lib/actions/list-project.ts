import {
  createAction,
  MarkdownVariant,
  Property,
} from '@activepieces/pieces-framework';
import {
  AuthenticationType,
  httpClient,
  HttpMethod,
} from '@activepieces/pieces-common';
import { activePieceAuth } from '../auth';

export const listProject = createAction({
  name: 'list_project',
  classification: 'SEARCH',
  auth: activePieceAuth,
  displayName: 'List Projects',
  description: 'Lists every project on your platform.',
  audience: 'both',
  aiMetadata: {
    description:
      'List all projects accessible to the authenticated Activepieces platform API key. Use to discover existing projects or resolve a project id before updating one. Takes no input; read-only and idempotent.',
    idempotent: true,
  },
  props: {
    info: Property.MarkDown({
      value: 'Returns every project with its ID, which Update Project needs.',
      variant: MarkdownVariant.INFO,
    }),
  },
  async run({ auth }) {
    const projects = await fetchAllProjects({
      baseApiUrl: auth.props.baseApiUrl,
      apiKey: auth.props.apiKey,
    });

    return { data: projects, next: null, previous: null };
  },
});

async function fetchAllProjects({
  baseApiUrl,
  apiKey,
}: {
  baseApiUrl: string;
  apiKey: string;
}): Promise<unknown[]> {
  let projects: unknown[] = [];
  let cursor: string | undefined = undefined;

  for (;;) {
    const response: { body: ProjectsPage } =
      await httpClient.sendRequest<ProjectsPage>({
        method: HttpMethod.GET,
        url: `${baseApiUrl}/projects`,
        queryParams: { limit: '100', ...(cursor ? { cursor } : {}) },
        authentication: {
          type: AuthenticationType.BEARER_TOKEN,
          token: apiKey,
        },
      });

    const page = response.body;
    projects = [...projects, ...page.data];

    const hasNext = Boolean(page.next);
    const isEmptyPage = page.data.length === 0;
    const isRepeatedCursor = page.next === cursor;
    if (!hasNext || isEmptyPage || isRepeatedCursor) {
      return projects;
    }
    cursor = page.next ?? undefined;
  }
}

type ProjectsPage = {
  data: unknown[];
  next: string | null;
  previous: string | null;
};
