import { useNavigate, useParams, useSearchParams } from 'react-router-dom';

import { authenticationSession } from '@/lib/authentication-session';

export function useMcpNav(): McpNav {
  const { tab, projectId: projectParam } = useParams();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const clientKey = params.get('client');
  const projectId = projectParam ?? authenticationSession.getProjectId() ?? '';
  const segment = toSegment(params.get('segment'));
  const isFromBrowse = params.has('browse');

  return {
    clientKey,
    segment,
    tab: toTab(tab),
    view: clientKey ? 'client' : isFromBrowse ? 'browse' : 'landing',
    projectId,
    showLanding: () => setParams({}),
    showBrowse: () => setParams({ browse: '1' }),
    showClient: (key: string) =>
      setParams(isFromBrowse ? { client: key, browse: '1' } : { client: key }),
    showPrevious: () => setParams(isFromBrowse ? { browse: '1' } : {}),
    showTab: (value: string) =>
      navigate(`/projects/${projectId}/mcp-server/${toTab(value)}`),
    selectSegment: (value: string) =>
      setParams(
        buildToolsParams({ projectId: null, segment: toSegment(value) }),
      ),
  };
}

export function buildToolsParams({
  projectId,
  segment,
}: {
  projectId: string | null;
  segment: McpToolSegment;
}): Record<string, string> {
  return {
    ...(projectId === null ? {} : { project: projectId }),
    ...(segment === DEFAULT_SEGMENT ? {} : { segment }),
  };
}

function toTab(value: string | undefined): McpTab {
  return value === 'connections' || value === 'tools' ? value : 'connect';
}

function toSegment(value: string | null): McpToolSegment {
  return value === 'pieces' ? value : DEFAULT_SEGMENT;
}

const DEFAULT_SEGMENT: McpToolSegment = 'built-in';

export type McpTab = 'connect' | 'tools' | 'connections';

export type McpToolSegment = 'built-in' | 'pieces';

export type McpView = 'landing' | 'browse' | 'client';

export type McpNav = {
  tab: McpTab;
  segment: McpToolSegment;
  view: McpView;
  clientKey: string | null;
  projectId: string;
  showLanding: () => void;
  showBrowse: () => void;
  showClient: (key: string) => void;
  showPrevious: () => void;
  showTab: (value: string) => void;
  selectSegment: (value: string) => void;
};
