import { createPiece } from '@activepieces/pieces-framework';
import { PieceCategory } from '@activepieces/pieces-framework';
import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { fathomAuth } from './lib/auth';
import { FATHOM_API_BASE } from './lib/common/constants';
import { listSites } from './lib/actions/list-sites';
import { getSite } from './lib/actions/get-site';
import { createEvent } from './lib/actions/create-event';
import { listEvents } from './lib/actions/list-events';
import { getAggregation } from './lib/actions/get-aggregation';
import { getCurrentVisitors } from './lib/actions/get-current-visitors';
import { createSite } from './lib/actions/create-site';
import { updateSite } from './lib/actions/update-site';
import { deleteSite } from './lib/actions/delete-site';
import { deleteEvent } from './lib/actions/delete-event';
import { listMilestones } from './lib/actions/list-milestones';
import { getMilestone } from './lib/actions/get-milestone';
import { createMilestone } from './lib/actions/create-milestone';
import { updateMilestone } from './lib/actions/update-milestone';
import { deleteMilestone } from './lib/actions/delete-milestone';
import { getPageviewStats } from './lib/actions/get-pageview-stats';
import { getEventStats } from './lib/actions/get-event-stats';
import { newSite } from './lib/triggers/new-site';
import { newEventName } from './lib/triggers/new-event-name';

export const fathomAnalytics = createPiece({
  displayName: 'Fathom Analytics',
  description:
    'Privacy-focused website analytics. Query your site traffic, manage sites, events and milestones, and generate custom reports.',
  minimumSupportedRelease: '0.88.2',
  logoUrl: 'https://cdn.activepieces.com/pieces/fathom-analytics.png',
  categories: [PieceCategory.MARKETING, PieceCategory.BUSINESS_INTELLIGENCE],
  auth: fathomAuth,
  actions: [
    listSites,
    getSite,
    createSite,
    updateSite,
    deleteSite,
    getCurrentVisitors,
    createEvent,
    listEvents,
    deleteEvent,
    getAggregation,
    getPageviewStats,
    getEventStats,
    listMilestones,
    getMilestone,
    createMilestone,
    updateMilestone,
    deleteMilestone,
    createCustomApiCallAction({
      auth: fathomAuth,
      baseUrl: () => FATHOM_API_BASE,
      authMapping: async (auth) => ({
        Authorization: `Bearer ${auth.secret_text}`,
      }),
    }),
  ],
  authors: ['Harmatta', 'sanket-a11y', 'OdaiAhmed99'],
  triggers: [newSite, newEventName],
});
