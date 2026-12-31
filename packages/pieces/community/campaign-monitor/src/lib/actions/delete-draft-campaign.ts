import {
  createAction,
  MarkdownVariant,
  Property,
} from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { makeRequest } from '../common/client';
import { campaignMonitorAuth } from '../auth';
import { clientId, draftCampaignId } from '../common/props';
import { deleteDraftCampaignOutputSchema } from '../output-schemas';

export const deleteDraftCampaignAction = createAction({
  auth: campaignMonitorAuth,
  name: 'delete_draft_campaign',
  classification: 'DESTRUCTIVE',
  displayName: 'Delete Draft Campaign',
  description: 'Permanently deletes a draft campaign.',
  audience: 'both',
  aiMetadata: {
    description:
      'Permanently deletes a Campaign Monitor draft campaign and its content; it cannot be restored. Pass only the ID of a draft: the ID of a scheduled campaign stops and deletes it, and the ID of a sent campaign removes that campaign from the account. Not idempotent: deleting the same campaign again fails because it no longer exists.',
    idempotent: false,
  },
  outputSchema: deleteDraftCampaignOutputSchema,
  propertyGroups: [
    {
      key: 'draft',
      display: 'section',
      label: 'Draft to delete',
      icon: 'trash',
      props: ['deleteNote', 'clientId', 'campaignId'],
    },
  ],
  props: {
    deleteNote: Property.MarkDown({
      value:
        'A deleted campaign cannot be restored. If you map the ID of a scheduled or sent campaign, that campaign is deleted too.',
      variant: MarkdownVariant.WARNING,
    }),
    clientId: clientId,
    campaignId: draftCampaignId,
  },
  async run({ propsValue, auth }) {
    await makeRequest({
      auth: { apiKey: auth.secret_text },
      method: HttpMethod.DELETE,
      path: `/campaigns/${propsValue.campaignId}.json`,
    });
    return {
      success: true,
      campaignId: propsValue.campaignId,
    };
  },
});
