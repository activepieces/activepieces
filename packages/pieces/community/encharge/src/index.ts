import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { archivePersonAction } from './lib/actions/archive-person';
import { createOrUpdatePersonAction } from './lib/actions/create-or-update-person';
import { findPeopleInSegmentAction } from './lib/actions/find-people-in-segment';
import { getPersonAction } from './lib/actions/get-person';
import { addTagAction, removeTagAction } from './lib/actions/person-tags';
import { recordEventAction } from './lib/actions/record-event';
import { unsubscribePersonAction } from './lib/actions/unsubscribe-person';
import { enchargeAuth } from './lib/auth';
import { enchargeApi } from './lib/common/client';
import { enchargeTriggers } from './lib/triggers/events';

export const encharge = createPiece({
  displayName: 'Encharge',
  description: 'Marketing automation for SaaS: manage people and tags, record events, and react when people change.',
  minimumSupportedRelease: '0.36.1',
  logoUrl: 'https://cdn.activepieces.com/pieces/encharge.png',
  categories: [PieceCategory.MARKETING],
  auth: enchargeAuth,
  authors: ['joeworkman'],
  actions: [
    createOrUpdatePersonAction,
    getPersonAction,
    findPeopleInSegmentAction,
    addTagAction,
    removeTagAction,
    recordEventAction,
    unsubscribePersonAction,
    archivePersonAction,
    createCustomApiCallAction({
      baseUrl: () => enchargeApi.BASE_URL,
      auth: enchargeAuth,
      authMapping: async (auth) => ({ 'X-Encharge-Token': auth.props.apiKey }),
    }),
  ],
  triggers: enchargeTriggers,
});
