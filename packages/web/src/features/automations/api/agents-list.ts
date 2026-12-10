import { AgentSummary } from '@activepieces/shared';

import { agentsApi } from '@/features/agents/api/agents';

async function listAll({
  projectId,
}: {
  projectId: string;
}): Promise<AgentSummary[]> {
  return listPages({ projectId, cursor: undefined, pages: 0 });
}

async function listPages({
  projectId,
  cursor,
  pages,
}: {
  projectId: string;
  cursor: string | undefined;
  pages: number;
}): Promise<AgentSummary[]> {
  const page = await agentsApi.list({
    projectId,
    cursor,
    limit: AGENTS_PAGE_SIZE,
  });
  if (!page.next || pages + 1 >= MAX_PAGES) {
    return page.data;
  }
  const rest = await listPages({
    projectId,
    cursor: page.next,
    pages: pages + 1,
  });
  return [...page.data, ...rest];
}

const AGENTS_PAGE_SIZE = 100;
const MAX_PAGES = 10;

export const automationsAgentsApi = { listAll };
