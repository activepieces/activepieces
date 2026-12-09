import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { automatumAuth } from '../auth';
import { automatumRequest, limitProp, listAll, PATHS } from '../common';

function getAction(name: string, noun: string, path: string) {
  return createAction({
    auth: automatumAuth,
    name: `get_${name}`,
    displayName: `Get ${noun}`,
    description: `Gets a ${noun.toLowerCase()} by ID.`,
    classification: 'READ',
    props: {
      id: Property.ShortText({ displayName: `${noun} ID`, required: true }),
    },
    async run({ auth, propsValue }) {
      return automatumRequest(auth.props, HttpMethod.GET, `${path}/${encodeURIComponent(propsValue.id)}`);
    },
  });
}

function listAction(name: string, nounPlural: string, path: string) {
  return createAction({
    auth: automatumAuth,
    name: `list_${name}`,
    displayName: `List ${nounPlural}`,
    description: `Lists ${nounPlural.toLowerCase()}.`,
    classification: 'READ',
    props: { limit: limitProp },
    async run({ auth, propsValue }) {
      return listAll(auth.props, path, propsValue.limit ?? undefined);
    },
  });
}

export const getSubscription = getAction('subscription', 'Subscription', PATHS.entitlements);
export const listSubscriptions = listAction('subscriptions', 'Subscriptions', PATHS.entitlements);
export const getPrivateOffer = getAction('private_offer', 'Private Offer', PATHS.privateOffers);
export const listPrivateOffers = listAction('private_offers', 'Private Offers', PATHS.privateOffers);
