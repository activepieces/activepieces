import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { tarventAuth } from '../auth';
import { tarventCommon } from '../common';
import { tarventClient } from '../common/client';
import { tarventOutputSchemas } from '../output-schemas';

export const sendCampaign = createAction({
  auth: tarventAuth,
  name: 'tarvent_send_campaign',
  classification: 'WRITE',
  displayName: 'Send Campaign',
  description: 'Sends a copy of a campaign to its audience now.',
  audience: 'human',
  aiMetadata: {
    description:
      'Sends a copy of an existing, fully configured Tarvent campaign to its whole audience immediately. Every run emails the audience again. Not available to AI agents.',
    idempotent: false,
  },
  outputSchema: tarventOutputSchemas.campaignSent,
  propertyGroups: [
    { key: 'campaign', display: 'section', label: 'Campaign', icon: 'send', props: ['campaignId', 'send_note'] },
  ],
  props: {
    campaignId: tarventCommon.campaignId(true, '', true),
    send_note: Property.MarkDown({
      value: 'Every run sends this campaign to its whole audience again. Check its sender, subject and content first.',
      variant: MarkdownVariant.WARNING,
    }),
  },
  async run(context) {
    const campaignId = tarventCommon.requireText({ value: context.propsValue.campaignId, label: 'Campaign' });
    const sendUtc = new Date().toISOString();
    await tarventClient.booleanMutation({
      auth: context.auth.props,
      operation: 'SendCampaignCopy',
      field: 'sendCampaignCopy',
      argDefs: '$id: String!, $sendsUtc: [DateTime!]!',
      args: 'id: $id, sendsUtc: $sendsUtc',
      variables: { id: campaignId, sendsUtc: [sendUtc] },
    });
    return { success: true, campaignId, sendUtc };
  },
});
