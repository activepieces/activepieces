import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { sevenAuth } from '../lib/auth';
import { callSevenApi } from '../common';

export const sendRcsAction = createAction({
  auth: sevenAuth,
  name: 'send-rcs',
  classification: 'WRITE',
  displayName: 'Send RCS',
  description: 'Sends a rich (RCS) message, with an optional fallback channel.',
  audience: 'both',
  aiMetadata: {
    description: 'Sends a Rich Communication Services (RCS) message via the seven gateway to a single recipient phone number, optionally falling back to SMS or webview if RCS is unavailable. Use when sending a rich messaging payload rather than plain SMS; supports scheduled dispatch (delay), TTL, and performance tracking. Each call dispatches a new message, so it is not idempotent.',
    idempotent: false,
  },
  propertyGroups: [
    { key: 'numbers', display: 'section', label: 'Numbers', icon: 'send', props: ['to', 'from'] },
    { key: 'message', display: 'section', label: 'Message', icon: 'text', props: ['text', 'fallback'] },
  ],
  props: {
    to: Property.ShortText({
      displayName: 'To',
      description: 'A phone number, or a seven contact or group name.',
      placeholder: '+49176123456789',
      width: 'half',
      required: true
    }),
    from: Property.ShortText({
      displayName: 'From',
      description: 'Your RCS agent ID. Empty: your first RCS sender.',
      width: 'half',
      required: false
    }),
    text: Property.LongText({
      displayName: 'Message',
      placeholder: 'Your order has shipped!',
      required: true
    }),
    fallback: Property.StaticDropdown({
      displayName: 'Fallback',
      description: 'Sent instead when the recipient cannot get RCS. Empty: none.',
      required: false,
      options: {
        options: [
          { label: 'SMS', value: 'sms' },
          { label: 'Webview', value: 'webview' }
        ]
      }
    }),
    delay: Property.DateTime({
      displayName: 'Send At',
      description: 'Leave empty to send right away.',
      advanced: true,
      required: false
    }),
    ttl: Property.Number({
      displayName: 'Validity',
      description: 'Minutes to keep trying to deliver. Default: 2880 (48 hours).',
      advanced: true,
      required: false
    }),
    label: Property.ShortText({
      displayName: 'Label',
      description: 'Groups messages in your statistics. Up to 100 letters, digits or . - _ @',
      advanced: true,
      required: false
    }),
    performance_tracking: Property.Checkbox({
      displayName: 'Track Link Clicks',
      description: 'Shortens links in the message and counts their clicks.',
      advanced: true,
      required: false
    }),
    foreign_id: Property.ShortText({
      displayName: 'Reference ID',
      description: 'Your own ID for delivery callbacks. Up to 64 letters, digits or . - _ @',
      advanced: true,
      required: false
    }),
  },
  async run(context) {
    const { 
      to, 
      text, 
      from, 
      delay, 
      fallback, 
      ttl, 
      label, 
      performance_tracking, 
      foreign_id 
    } = context.propsValue;

    const response = await callSevenApi({
      body: {
        to,
        text,
        from,
        delay: delay ? new Date(delay).toISOString().replace('T', ' ').substring(0, 19) : undefined,
        fallback,
        ttl,
        label,
        performance_tracking,
        foreign_id
      },
      method: HttpMethod.POST
    }, 'rcs/messages', context.auth.secret_text);

    return response.body;
  }
});
