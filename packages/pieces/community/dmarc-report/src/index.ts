import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { addDomainAction } from './lib/actions/add-domain';
import { findAggregateReportsAction } from './lib/actions/find-aggregate-reports';
import { findAlertsAction } from './lib/actions/find-alerts';
import { findDomainsAction } from './lib/actions/find-domains';
import { findFailureReportsAction } from './lib/actions/find-failure-reports';
import { getAlignmentFailuresAction } from './lib/actions/get-alignment-failures';
import { getComplianceSummaryAction } from './lib/actions/get-compliance-summary';
import { getComplianceTrendAction } from './lib/actions/get-compliance-trend';
import { getDomainAction } from './lib/actions/get-domain';
import { getReportStatsAction } from './lib/actions/get-report-stats';
import { getTopSourcesAction } from './lib/actions/get-top-sources';
import { dmarcReportAuth } from './lib/auth';
import { dmarcReportApi } from './lib/common/client';
import { newAggregateReportTrigger, newFailureReportTrigger } from './lib/triggers/new-reports';

export const dmarcReport = createPiece({
  displayName: 'DMARC Report',
  description: 'Monitor DMARC, SPF and DKIM for your domains.',
  minimumSupportedRelease: '0.36.1',
  logoUrl: 'https://cdn.activepieces.com/pieces/dmarc-report.png',
  categories: [PieceCategory.DEVELOPER_TOOLS],
  auth: dmarcReportAuth,
  authors: ['joeworkman'],
  actions: [
    findDomainsAction,
    getDomainAction,
    addDomainAction,
    getComplianceSummaryAction,
    getReportStatsAction,
    getTopSourcesAction,
    getAlignmentFailuresAction,
    getComplianceTrendAction,
    findAggregateReportsAction,
    findFailureReportsAction,
    findAlertsAction,
    createCustomApiCallAction({
      baseUrl: () => dmarcReportApi.BASE_URL,
      auth: dmarcReportAuth,
      authMapping: async (auth) => dmarcReportApi.authHeader(auth.secret_text),
    }),
  ],
  triggers: [newAggregateReportTrigger, newFailureReportTrigger],
});
