import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { httpClient, HttpMethod } from '@activepieces/pieces-common';
import { freshdeskAuth } from '../..';

export const getContacts = createAction({
  auth: freshdeskAuth,
  name: 'get_contacts',
  classification: 'SEARCH',
  displayName: 'Get Freshdesk Contacts',
  description: 'Lists contacts, with optional filters.',
  audience: 'both',
  aiMetadata: { description: 'List Freshdesk contacts, optionally narrowing the results by an attribute filter (email, mobile, phone, company ID, or updated-since) and/or a state filter (blocked, deleted, unverified, verified); with no filters it returns all contacts. Use to search for or enumerate contacts when you do not already have a contact ID. Per-page count caps at 100 (set 0 for the default page). Read-only and idempotent.', idempotent: true },

  props: {
    filter_type: Property.StaticDropdown({
      displayName: 'Filter By',
      width: 'half',
      defaultValue: '',
      required: false,
      options: {
        options: [
          {
            label: 'Email',
            value: 'email',
          },
          {
            label: 'Mobile',
            value: 'mobile',
          },
          {
            label: 'Phone',
            value: 'phone',
          },
          {
            label: 'Company ID',
            value: 'company_id',
          },
          {
            label: 'Updated Since',
            value: 'updated_since',
          },
        ],
      },
    }),
    filter_value: Property.ShortText({
      displayName: 'Filter Value',
      description: 'Needed when Filter By is set.',
      placeholder: 'jane@example.com',
      width: 'half',
      required: false,
      defaultValue: '',
    }),
    filter_info: Property.MarkDown({
      value: 'Filter By and Filter Value work together: fill in both or neither. For Updated Since, enter a date like 2026-01-31T00:00:00Z.',
      variant: MarkdownVariant.INFO,
    }),
    filter_status: Property.StaticDropdown({
      displayName: 'Contact State',
      description: 'Leave empty to leave out blocked and deleted contacts.',
      defaultValue: '',
      required: false,
      options: {
        options: [
          {
            label: 'Blocked',
            value: 'blocked',
          },
          {
            label: 'Deleted',
            value: 'deleted',
          },
          {
            label: 'Unverified',
            value: 'unverified',
          },
          {
            label: 'Verified',
            value: 'verified',
          },
        ],
      },
    }),
    per_page: Property.Number({
      displayName: 'Max Results',
      description: "From 1 to 100. Enter 0 for Freshdesk's default of 30.",
      required: true,
      defaultValue: 0,
    }),
    results_info: Property.MarkDown({
      value: "This step can't get more than 100 contacts, even if you have more.",
      variant: MarkdownVariant.INFO,
    }),
  },
  propertyGroups: [
    {
      key: 'filters',
      display: 'section',
      label: 'Filter contacts',
      icon: 'filter',
      props: ['filter_type', 'filter_value', 'filter_info', 'filter_status'],
    },
    {
      key: 'results',
      display: 'section',
      label: 'Results',
      icon: 'sliders',
      props: ['per_page', 'results_info'],
    },
  ],

  async run(context) {
    const FDapiToken = context.auth.props.access_token;

    const headers = {
      Authorization: FDapiToken,
      'Content-Type': 'application/json',
    };

    // not needed for gettickets ?${queryParams.toString()}
    const queryParams = new URLSearchParams();
    if (
      context.propsValue.filter_type?.valueOf != null &&
      context.propsValue.filter_value?.valueOf != null
    ) {
      queryParams.append(
        context.propsValue.filter_type?.toString(),
        context.propsValue.filter_value || ''
      );
    }
    if (context.propsValue.filter_status?.valueOf != null) {
      queryParams.append('state', context.propsValue.filter_status || '');
    }
    if (context.propsValue.per_page != 0) {
      queryParams.append(
        'per_page',
        context.propsValue.per_page.toString() || '100'
      );
    }
    // Remove trailing slash from base_url
    const baseUrl = context.auth.props.base_url.replace(/\/$/, '');
    const url = `${baseUrl}/api/v2/contacts/?${queryParams.toString()}`;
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
