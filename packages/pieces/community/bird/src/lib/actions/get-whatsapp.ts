import { HttpMethod } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { birdAuth } from '../auth';
import { birdClient } from '../common/client';
import { birdProps } from '../common/props';
import { birdOutputSchemas } from '../output-schemas';

export const getWhatsappAction = createAction({
  auth: birdAuth,
  name: 'whatsapp_get',
  displayName: 'Get WhatsApp Message',
  description: "Get a WhatsApp message's status and details.",
  audience: 'both',
  classification: 'READ',
  aiMetadata: {
    description:
      "Get a message's current status and details by its ID. Use the message ID returned by the matching send action to read its current delivery status. This is a read-only request; accepted and delivered are different states.",
    idempotent: true,
  },
  props: {
    messageId: birdProps.messageId({ required: true }),
  },
  outputSchema: birdOutputSchemas.whatsappMessage,
  async run({ auth, propsValue }) {
    return await birdClient.request({
      auth,
      method: HttpMethod.GET,
      path: `/v1/whatsapp/messages/${encodeURIComponent(propsValue.messageId)}`,
    });
  },
});
