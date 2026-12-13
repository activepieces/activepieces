import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { dripAuth } from '../auth';
import { dripApi } from '../common/client';
import { dripProps } from '../common/props';
import { dripOutputSchemas } from '../output-schemas';

export const removeFromCampaignAction = createAction({
  auth: dripAuth,
  name: 'remove_from_campaign',
  displayName: 'Remove Subscriber from Email Series',
  description: 'Removes a subscriber from one Email Series, or from all of them when no ID is given.',
  classification: 'WRITE',
  audience: 'both',
  aiMetadata: {
    description:
      'Removes a subscriber (by email or ID) from one Drip Email Series Campaign, or from every email series when Campaign ID is empty, so they stop receiving those sequences; they stay subscribed to other mailings. Returns the subscriber. Repeating it changes nothing more, so it is idempotent.',
    idempotent: true,
  },
  propertyGroups: [
    { key: 'subscriber', display: 'section', label: 'Subscriber', icon: 'user', props: ['subscriber', 'campaignId'] },
  ],
  props: {
    accountId: dripProps.accountId(),
    subscriber: dripProps.subscriber(),
    campaignId: Property.ShortText({
      displayName: 'Email Series ID',
      description: 'Leave empty to remove them from every email series.',
      placeholder: '123456',
      required: false,
    }),
  },
  outputSchema: dripOutputSchemas.subscriber,
  async run({ auth, propsValue }) {
    const token = auth.secret_text;
    const segment = dripApi.seg({ value: propsValue.subscriber, label: 'Subscriber Email or ID' });
    const campaignText = dripApi.optionalText(propsValue.campaignId);
    const campaignId = campaignText === undefined ? undefined : dripApi.parseNumericId({ value: campaignText, label: 'Email Series ID' });
    const accountId = await dripApi.resolveAccountId({ token, accountId: propsValue.accountId });
    const body = await dripApi.request<unknown>({
      token,
      method: HttpMethod.POST,
      path: `${dripApi.accountPath(accountId)}/subscribers/${segment}/remove`,
      operation: 'remove subscriber from email series',
      query: { campaign_id: campaignId },
    });
    return dripApi.firstRecord({ body, key: 'subscribers', operation: 'remove subscriber from email series' });
  },
});
