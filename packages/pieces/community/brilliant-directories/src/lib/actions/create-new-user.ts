import { createAction, Property } from '@activepieces/pieces-framework';
import { httpClient, HttpMethod } from '@activepieces/pieces-common';
import { brilliantDirectoriesAuth } from '../..';
import { parseDirectoryURL } from '../common/brilliant-directories-common';

export const createNewUser = createAction({
  name: 'create_new_user',
  classification: 'WRITE',
  auth: brilliantDirectoriesAuth,
  displayName: 'Create User',
  description: 'Creates a new member account on your Brilliant Directories site.',
  audience: 'both',
  aiMetadata: { description: 'Registers a new member account on a Brilliant Directories site via the v2 user/create API. Use to onboard a member when you have their email, password, and a subscription ID that maps to a membership plan; extra profile fields can be passed through the Meta object. Not idempotent — each call creates a new account, so calling twice with the same email may produce a duplicate or fail.', idempotent: false },
  props: {
    email: Property.ShortText({
      displayName: 'Email',
      description: 'The email address the new member signs in with.',
      placeholder: 'jane@example.com',
      required: true,
    }),
    password: Property.ShortText({
      displayName: 'Password',
      description: 'The password the new member signs in with.',
      required: true,
    }),
    subscription: Property.ShortText({
      displayName: 'Membership Plan ID',
      description: 'ID of a plan listed under Finance > Membership Plans in your admin.',
      placeholder: '3',
      required: true,
    }),
    meta: Property.Json({
      displayName: 'Extra Profile Fields',
      description: "More profile fields as JSON, keyed by your site's field names.",
      required: false,
      advanced: true,
    }),
  },

  async run(context) {
    const siteUrl = parseDirectoryURL(context.auth.props.site_url);

    // Compile the request
    const CREATE_NEW_USER_URL = siteUrl + '/v2/user/create';
    const headers = {
      accept: 'application/json',
      'X-Api-Key': context.auth.props.api_key,
      'Content-Type': 'application/x-www-form-urlencoded',
    };
    const body = {
      email: context.propsValue.email,
      password: context.propsValue.password,
      subscription_id: context.propsValue.subscription,
      ...context.propsValue.meta,
    };

    // send the request
    const request = await httpClient.sendRequest<string[]>({
      method: HttpMethod.POST,
      url: CREATE_NEW_USER_URL,
      headers: headers,
      body: body,
    });

    // return the request
    return request;
  },
});
