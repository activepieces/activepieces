import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { talkableAuth } from '../../common/auth';
import { talkableClient } from '../../common/client';

export const updatePerson = createAction({
  name: 'update_person',
  classification: 'WRITE',
  auth: talkableAuth,
  displayName: 'Update person',
  description: 'Update person by email',
  audience: 'both',
  aiMetadata: { description: 'Update a Talkable person identified by email, setting profile fields such as name, phone, username, customer ID, custom properties, and opt-in/unsubscribe status. Use to keep an existing customer\'s details or subscription state current. Idempotent: it overwrites the same fields to the same values on repeat; the email is required.', idempotent: true },
  props: {
    email: Property.ShortText({
      displayName: 'Person email',
      description: undefined,
      required: true,
    }),
    first_name: Property.ShortText({
      displayName: 'Person first name',
      description: undefined,
      required: false,
    }),
    last_name: Property.ShortText({
      displayName: 'Person last name',
      description: undefined,
      required: false,
    }),
    phone_number: Property.ShortText({
      displayName: 'Person phone number',
      description: undefined,
      required: false,
    }),
    username: Property.ShortText({
      displayName: 'Person username',
      description: undefined,
      required: false,
    }),
    customer_id: Property.Number({
      displayName: 'Customer ID',
      description: undefined,
      required: false,
    }),
    custom_properties: Property.Object({
      displayName: 'Custom properties',
      description: undefined,
      required: false,
    }),
    gated_param_subscribed: Property.StaticDropdown({
      displayName: 'Opt-in status',
      description: 'Opt-in status true/false',
      required: false,
      options: {
        options: [
          {
            label: 'true',
            value: 'true',
          },
          {
            label: 'false',
            value: 'false',
          },
        ],
      },
    }),
    unsubscribed: Property.StaticDropdown({
      displayName: 'Unsubscribe status',
      description: 'Unsubscribe status true/false',
      required: false,
      options: {
        options: [
          {
            label: 'true',
            value: 'true',
          },
          {
            label: 'false',
            value: 'false',
          },
        ],
      },
    }),
    unsubscribed_at: Property.DateTime({
      displayName: 'Unsubscribed date',
      description: undefined,
      required: false,
    }),
  },
  async run(context) {
    const { site, api_key } = context.auth.props;
    const {
      email,
      first_name,
      last_name,
      phone_number,
      username,
      customer_id,
      custom_properties,
      gated_param_subscribed,
      unsubscribed,
      unsubscribed_at,
    } = context.propsValue;
    return talkableClient.request({
      auth: { api_key },
      method: HttpMethod.PUT,
      path: ['people', email],
      body: {
        site_slug: site,
        data: {
          first_name,
          last_name,
          phone_number,
          username,
          customer_id,
          custom_properties,
          gated_param_subscribed,
          unsubscribed,
          unsubscribed_at,
        },
      },
    });
  },
});
