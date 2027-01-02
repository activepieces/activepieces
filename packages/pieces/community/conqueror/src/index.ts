import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { createProjectAction } from './lib/actions/create-project';
import { getAiSearchVisibilityAction } from './lib/actions/get-ai-search-visibility';
import { getBacklinksOverviewAction } from './lib/actions/get-backlinks-overview';
import { getDomainOverviewAction } from './lib/actions/get-domain-overview';
import { getKeywordMetricsAction } from './lib/actions/get-keyword-metrics';
import { getRankedKeywordsAction } from './lib/actions/get-ranked-keywords';
import { getSerpResultsAction } from './lib/actions/get-serp-results';
import { getSiteAuditIssuesAction } from './lib/actions/get-site-audit-issues';
import { getSiteAuditStatusAction } from './lib/actions/get-site-audit-status';
import { listProjectsAction } from './lib/actions/list-projects';
import { listSavedKeywordsAction } from './lib/actions/list-saved-keywords';
import { researchKeywordsAction } from './lib/actions/research-keywords';
import { saveKeywordsAction } from './lib/actions/save-keywords';
import { startSiteAuditAction } from './lib/actions/start-site-audit';
import { conquerorAuth } from './lib/auth';
import { conquerorUrl } from './lib/common/api-url';

export const conqueror = createPiece({
  displayName: 'Conqueror',
  description:
    'AI agent that runs your SEO: keyword research, SERPs, domains, backlinks, site audits and AI search visibility.',
  minimumSupportedRelease: '0.36.1',
  logoUrl: 'https://cdn.activepieces.com/pieces/conqueror.png',
  categories: [PieceCategory.MARKETING],
  auth: conquerorAuth,
  authors: ['biny001'],
  actions: [
    researchKeywordsAction,
    getKeywordMetricsAction,
    listSavedKeywordsAction,
    saveKeywordsAction,
    getSerpResultsAction,
    getDomainOverviewAction,
    getRankedKeywordsAction,
    getBacklinksOverviewAction,
    startSiteAuditAction,
    getSiteAuditStatusAction,
    getSiteAuditIssuesAction,
    getAiSearchVisibilityAction,
    listProjectsAction,
    createProjectAction,
    createCustomApiCallAction({
      baseUrl: (auth) => conquerorUrl.apiBaseUrl(auth?.props.baseUrl),
      auth: conquerorAuth,
      authMapping: async (auth) => ({
        Authorization: `Bearer ${auth.props.apiKey}`,
      }),
    }),
  ],
  triggers: [],
});
