import { mailchimpOutputSchemas } from '../common/output-schemas';
import { createAction, Property } from '@activepieces/pieces-framework';
import { getAccessTokenOrThrow, HttpMethod } from '@activepieces/pieces-common';
import { mailchimpApi } from '../common/client';
import { mailchimpCommon } from '../common';
import { mailchimpAuth } from '../..';
import mailchimp from '@mailchimp/mailchimp_marketing';
import { MailchimpClient } from '../common/types';
import crypto from 'crypto';

export const archiveSubscriber = createAction({
  auth: mailchimpAuth,
  name: 'archive_subscriber',
  classification: 'DESTRUCTIVE',
  displayName: 'Archive Subscriber',
  description: 'Archive an existing audience member',
  audience: 'both',
  aiMetadata: { description: 'Archives a member from an audience (list); the identifier accepts an MD5 hash of the lowercase email, the raw email (auto-hashed), or a contact_id. Use to remove a contact from active sending while preserving their record. Idempotent: archiving an already-archived or absent member converges to the same state.', idempotent: true },
  outputSchema: mailchimpOutputSchemas['archiveSubscriber'],
  propertyGroups: [
    {
      key: 'subscriber',
      display: 'section',
      label: 'Subscriber to Archive',
      icon: 'trash',
      props: ['list_id', 'subscriber_hash'],
    },
  ],
  props: {
    list_id: mailchimpCommon.mailChimpListIdDropdown,
    subscriber_hash: Property.ShortText({
      displayName: 'Email or Subscriber Hash',
      description: 'Email address, or the MD5 hash of the lowercase email.',
      placeholder: 'jane@example.com',
      required: true,
    }),
  },
  async run(context) {
    const accessToken = getAccessTokenOrThrow(context.auth);
    const server = await mailchimpCommon.getMailChimpServerPrefix(accessToken);
    
    const client = mailchimp as unknown as MailchimpClient;
    client.setConfig({
      accessToken: accessToken,
      server: server,
    });

    try {
      let subscriberHash = context.propsValue.subscriber_hash;
      
      // If it looks like an email, convert to MD5 hash
      if (subscriberHash.includes('@')) {
        subscriberHash = crypto.createHash('md5').update(subscriberHash.toLowerCase()).digest('hex');
      }

      await client.lists.deleteListMember(context.propsValue.list_id!, subscriberHash);

      return {
        success: true,
        already_archived: false,
        message: 'Subscriber archived successfully',
        list_id: context.propsValue.list_id,
        subscriber_hash: subscriberHash,
        archived_at: new Date().toISOString(),
      };
    } catch (error: any) {
      if (error.status === 404) {
        return {
          success: false,
          error: 'Subscriber not found',
          message: 'The subscriber could not be found in the specified list.',
          detail: error.detail || 'The requested resource could not be found',
        };
      }
      
      if (error.status === 405) {
        const identifier = context.propsValue.subscriber_hash;
        return {
          success: true,
          already_archived: true,
          message: 'Subscriber was already archived',
          list_id: context.propsValue.list_id,
          subscriber_hash: identifier.includes('@') ? mailchimpCommon.getMD5EmailHash(identifier) : identifier,
          archived_at: null,
        };
      }
      throw mailchimpApi.toMailchimpError({ error, operation: 'archive subscriber', method: HttpMethod.DELETE });
    }
  },
});
