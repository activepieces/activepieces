import { createPiece } from '@activepieces/pieces-framework';
import { sendpulseAuth } from './lib/common/auth';
import { newSubscriberTrigger } from './lib/triggers/new-subscriber';
import { newUnsubscriberTrigger } from './lib/triggers/new-unsubscriber';
import { updatedSubscriberTrigger } from './lib/triggers/updated-subscriber';
import { addSubscriberAction } from './lib/actions/add-subscriber';
import { changeVariableForSubscriberAction } from './lib/actions/change-variable-for-subscriber';
import { deleteContactAction } from './lib/actions/delete-contact';
import { unsubscribeUserAction } from './lib/actions/unsubscribe-user';
import { updateSubscriberAction } from './lib/actions/update-subscriber';
import { sendpulseCustomApiCall } from './lib/actions/custom-api-call';

export const sendpulse = createPiece({
  displayName: 'SendPulse',
  auth: sendpulseAuth,
  minimumSupportedRelease: '0.88.2',
  logoUrl: 'https://cdn.activepieces.com/pieces/sendpulse.png',
  authors: ['aryel780', 'onyedikachi-david', 'Talaljaber'],
  actions: [
    addSubscriberAction,
    changeVariableForSubscriberAction,
    deleteContactAction,
    unsubscribeUserAction,
    updateSubscriberAction,
    sendpulseCustomApiCall,
  ],
  triggers: [
    newSubscriberTrigger,
    newUnsubscriberTrigger,
    updatedSubscriberTrigger,
  ],
});
