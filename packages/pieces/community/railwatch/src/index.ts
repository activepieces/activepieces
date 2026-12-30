import { PieceCategory, createPiece } from '@activepieces/pieces-framework';
import { railwatchAuth } from './lib/common/auth';
import { createMonitorAction } from './lib/actions/create-monitor';
import { findMonitorsAction } from './lib/actions/find-monitors';
import { pauseMonitorAction } from './lib/actions/pause-monitor';
import { newChangeAlertTrigger } from './lib/triggers/new-change-alert';

export const railwatch = createPiece({
  displayName: 'RailWatch',
  description:
    'Watch Wellfound startup job searches for new roles and changes to title, role, locations or published salary ceiling, plus any configured RailWatch monitor.',
  auth: railwatchAuth,
  minimumSupportedRelease: '0.82.0',
  logoUrl: 'https://cdn.activepieces.com/pieces/railwatch.png',
  categories: [
    PieceCategory.HUMAN_RESOURCES,
    PieceCategory.SALES_AND_CRM,
    PieceCategory.BUSINESS_INTELLIGENCE,
  ],
  authors: ['benthepythondev00'],
  actions: [createMonitorAction, findMonitorsAction, pauseMonitorAction],
  triggers: [newChangeAlertTrigger],
});
