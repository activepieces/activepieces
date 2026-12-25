import { createAction, Property } from '@activepieces/pieces-framework';
import { httpClient, HttpMethod } from '@activepieces/pieces-common';
import { freshdeskAuth } from '../..';

export const getContactFromID = createAction({
  auth: freshdeskAuth,
  name: 'get_contact_from_id',
  classification: 'READ',
  displayName: 'Get Contact from ID',
  description: 'Gets the details of one contact by its ID.',
  audience: 'both',
  aiMetadata: { description: 'Fetch the full details of a single Freshdesk contact by its numeric contact ID. Use when you already have a specific contact ID and need its record; to look up contacts by email, phone, or other attributes use Get Freshdesk Contacts instead. Requires a valid contact ID. Read-only and idempotent.', idempotent: true },

  props: {
    contactid: Property.ShortText({
      displayName: 'Contact ID',
      description: "The number in the contact's page address, or one from an earlier step.",
      placeholder: '43012345678',
      required: true,
    }),
  },

  async run(context) {
    const FDapiToken = context.auth.props.access_token;
    const FDcontactID = context.propsValue.contactid;

    const headers = {
      Authorization: FDapiToken,
      'Content-Type': 'application/json',
    };

    // Remove trailing slash from base_url
    const baseUrl = context.auth.props.base_url.replace(/\/$/, '');
    // not needed for gettickets ?${queryParams.toString()}
    const url = `${baseUrl}/api/v2/contacts/${FDcontactID}`;
    const httprequestdata = {
      method: HttpMethod.GET,
      url,
      headers,
    };
    const response = await httpClient.sendRequest(httprequestdata);

    if (response.status == 200) {
      return response.body;
    } else {
      return response;
    }
  },
});
