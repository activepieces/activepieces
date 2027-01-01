import { createPiece } from '@activepieces/pieces-framework';
import { PieceCategory } from '@activepieces/pieces-framework';
import { addAnnotationAction } from './lib/actions/add-annotation';
import { matomoCustomApiCall } from './lib/actions/custom-api-call';
import { deleteAnnotationAction } from './lib/actions/delete-annotation';
import { getGoalConversionsAction } from './lib/actions/get-goal-conversions';
import { getRecentVisitsAction } from './lib/actions/get-recent-visits';
import { getReferrersAction } from './lib/actions/get-referrers';
import { getTopPagesAction } from './lib/actions/get-top-pages';
import { getVisitsSummaryAction } from './lib/actions/get-visits-summary';
import { listAnnotationsAction } from './lib/actions/list-annotations';
import { listGoalsAction } from './lib/actions/list-goals';
import { listSitesAction } from './lib/actions/list-sites';
import { trackEventAction } from './lib/actions/track-event';
import { matomoAuth } from './lib/auth';
import { newVisitTrigger } from './lib/triggers/new-visit';

export const matomo = createPiece({
  displayName: 'Matomo',
  description: 'Open source alternative to Google Analytics',

  auth: matomoAuth,
  minimumSupportedRelease: '0.88.2',
  logoUrl: 'https://cdn.activepieces.com/pieces/matomo.png',
  categories: [PieceCategory.BUSINESS_INTELLIGENCE],
  authors: ["joeworkman","kishanprmr","MoShizzle","abuaboud","Talaljaber"],
  actions: [
    addAnnotationAction,
    listAnnotationsAction,
    deleteAnnotationAction,
    listSitesAction,
    getVisitsSummaryAction,
    getTopPagesAction,
    getReferrersAction,
    listGoalsAction,
    getGoalConversionsAction,
    getRecentVisitsAction,
    trackEventAction,
    matomoCustomApiCall,
  ],
  triggers: [newVisitTrigger],
});
