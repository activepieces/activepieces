import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import {
  HttpMethod,
  httpClient,
} from '@activepieces/pieces-common';
import { zendeskAuth } from '../auth';
import { getZendeskAuthentication, getZendeskBaseUrl } from '../common/client';
import {
  organizationIdDropdown,
  customRoleIdDropdown,
  agentBrandIdDropdown,
  groupIdDropdown,
  userFieldsDynamicProp,
} from '../common/props';
import { createUserOutputSchema } from '../output-schemas';

export const createUserAction = createAction({
  auth: zendeskAuth,
  name: 'create-user',
  outputSchema: createUserOutputSchema,
  classification: 'WRITE',
  displayName: 'Create User',
  description: 'Add a new user to the Zendesk instance.',
  audience: 'human',
  aiMetadata: { description: 'Creates a new user (end-user, agent, or admin; defaults to end-user) in the Zendesk instance; only the name is required. Use to add a customer, agent, or admin account, optionally setting email, phone, role, organization (by ID or by new organization name), tags, custom user fields, and additional identities. A verification email is sent unless skipped. Not idempotent: each call creates a distinct user, and a duplicate email fails validation.', idempotent: false },
  props: {
    name: Property.ShortText({
      displayName: 'Name',
      placeholder: 'Jane Doe',
      required: true,
      width: 'half',
    }),
    email: Property.ShortText({
      displayName: 'Email',
      placeholder: 'jane@example.com',
      required: false,
      width: 'half',
    }),
    phone: Property.ShortText({
      displayName: 'Phone',
      placeholder: '+15551234567',
      required: false,
      width: 'half',
    }),
    alias: Property.ShortText({
      displayName: 'Alias',
      description: 'Shown to customers.',
      required: false,
      width: 'half',
    }),
    role: Property.StaticDropdown({
      displayName: 'Role',
      description: 'Empty: End User, or Agent if a Custom Role is set.',
      required: false,
      options: {
        disabled: false,
        placeholder: 'Select role',
        options: [
          { label: 'End User', value: 'end-user' },
          { label: 'Agent', value: 'agent' },
          { label: 'Admin', value: 'admin' },
        ],
      },
    }),
    custom_role_id: customRoleIdDropdown,
    default_group_id: groupIdDropdown,
    ticket_restriction: Property.StaticDropdown({
      displayName: 'Ticket Restriction',
      description: 'Which tickets an agent can see.',
      required: false,
      options: {
        disabled: false,
        placeholder: 'Select restriction',
        options: [
          { label: 'Organization', value: 'organization' },
          { label: 'Groups', value: 'groups' },
          { label: 'Assigned', value: 'assigned' },
          { label: 'Requested', value: 'requested' },
        ],
      },
    }),
    agent_brand_ids: agentBrandIdDropdown,
    org_info: Property.MarkDown({
      value: 'Pick an organization, or type a name to create a new one.',
      variant: MarkdownVariant.INFO,
    }),
    organization_id: organizationIdDropdown({ required: false }),
    organization_name: Property.ShortText({
      displayName: 'Organization Name',
      description: 'Created if it does not exist.',
      placeholder: 'Acme Inc',
      required: false,
    }),
    time_zone: Property.ShortText({
      displayName: 'Time Zone',
      placeholder: 'America/New_York',
      required: false,
      width: 'half',
    }),
    locale: Property.ShortText({
      displayName: 'Locale',
      placeholder: 'en-US',
      required: false,
      width: 'half',
    }),
    external_id: Property.ShortText({
      displayName: 'External ID',
      description: 'Your own ID, to link the user to another system.',
      required: false,
    }),
    tags: Property.Array({
      displayName: 'Tags',
      required: false,
    }),
    details: Property.LongText({
      displayName: 'Details',
      description: 'Shown to agents on the user.',
      required: false,
      advanced: true,
    }),
    notes: Property.LongText({
      displayName: 'Notes',
      description: 'Internal notes for agents.',
      required: false,
      advanced: true,
    }),
    signature: Property.LongText({
      displayName: 'Signature',
      description: "Added to the agent's email replies.",
      required: false,
      advanced: true,
    }),
    verified: Property.Checkbox({
      displayName: 'Verified',
      description: 'Mark the email as verified.',
      required: false,
      advanced: true,
    }),
    active: Property.Checkbox({
      displayName: 'Active',
      required: false,
      advanced: true,
    }),
    shared: Property.Checkbox({
      displayName: 'Shared',
      description: 'Shared from another Zendesk account.',
      required: false,
      advanced: true,
    }),
    shared_agent: Property.Checkbox({
      displayName: 'Shared Agent',
      description: 'Agent shared from another Zendesk account.',
      required: false,
      advanced: true,
    }),
    moderator: Property.Checkbox({
      displayName: 'Moderator',
      description: 'Can moderate Help Center community posts.',
      required: false,
      advanced: true,
    }),
    suspended: Property.Checkbox({
      displayName: 'Suspended',
      description: 'The user cannot sign in.',
      required: false,
      advanced: true,
    }),
    restricted_agent: Property.Checkbox({
      displayName: 'Restricted Agent',
      description: 'Agent sees only the tickets in Ticket Restriction.',
      required: false,
      advanced: true,
    }),
    only_private_comments: Property.Checkbox({
      displayName: 'Only Private Comments',
      description: 'Can only add internal notes.',
      required: false,
      advanced: true,
    }),
    report_csv: Property.Checkbox({
      displayName: 'Report CSV',
      description: 'Can download CSV reports.',
      required: false,
      advanced: true,
    }),
    skip_verify_email: Property.Checkbox({
      displayName: 'Skip Verify Email',
      description: 'Do not send the verification email.',
      required: false,
      advanced: true,
    }),
    user_fields: userFieldsDynamicProp,
    identities: Property.Json({
      displayName: 'Identities',
      description: 'Extra emails or accounts, as a JSON list of type and value.',
      required: false,
      advanced: true,
    }),
  },
  propertyGroups: [
    {
      key: 'user',
      display: 'section',
      label: 'User',
      icon: 'user',
      props: ['name', 'email', 'phone', 'alias'],
    },
    {
      key: 'access',
      display: 'section',
      label: 'Role and Access',
      icon: 'users',
      props: ['role', 'custom_role_id', 'default_group_id', 'ticket_restriction', 'agent_brand_ids'],
    },
    {
      key: 'organization',
      display: 'section',
      label: 'Organization',
      icon: 'inbox',
      props: ['org_info', 'organization_id', 'organization_name'],
    },
    {
      key: 'profile',
      display: 'section',
      label: 'Profile',
      icon: 'text',
      props: ['time_zone', 'locale', 'external_id', 'tags'],
    },
  ],
  async run({ propsValue, auth }) {
    const authentication = auth;
    const {
      name,
      email,
      role,
      custom_role_id,
      organization_id,
      organization_name,
      phone,
      alias,
      details,
      notes,
      external_id,
      time_zone,
      locale,
      verified,
      active,
      shared,
      shared_agent,
      moderator,
      suspended,
      restricted_agent,
      only_private_comments,
      report_csv,
      skip_verify_email,
      ticket_restriction,
      signature,
      default_group_id,
      agent_brand_ids,
      tags,
      user_fields,
      identities,
    } = propsValue;

    const user: Record<string, unknown> = {
      name,
    };

    if (email) {
      user.email = email;
    }

    if (role) {
      user.role = role;
      if (role === 'agent' && custom_role_id) {
        user.custom_role_id = custom_role_id;
      }
    } else if (custom_role_id) {
      user.role = 'agent';
      user.custom_role_id = custom_role_id;
    }

    if (organization_id) {
      user.organization_id = organization_id;
    } else if (organization_name) {
      user.organization = {
        name: organization_name,
      };
    }

    const booleanParams = {
      verified,
      active,
      shared,
      shared_agent,
      moderator,
      suspended,
      restricted_agent,
      only_private_comments,
      report_csv,
    };

    for (const [key, value] of Object.entries(booleanParams)) {
      if (value !== undefined && value !== null) {
        user[key] = value;
      }
    }

    const optionalParams = {
      phone,
      alias,
      details,
      notes,
      external_id,
      time_zone,
      locale,
      ticket_restriction,
      signature,
      default_group_id,
      tags,
    };

    for (const [key, value] of Object.entries(optionalParams)) {
      if (value !== null && value !== undefined && value !== '') {
        user[key] = value;
      }
    }

    if (
      agent_brand_ids &&
      Array.isArray(agent_brand_ids) &&
      agent_brand_ids.length > 0
    ) {
      const brandIds = agent_brand_ids.map((id) =>
        typeof id === 'string' ? parseInt(id) : id
      );
      user.agent_brand_ids = brandIds;
    }

    if (user_fields && typeof user_fields === 'object') {
      try {
        const fieldsResponse = await httpClient.sendRequest({
          url: `${getZendeskBaseUrl(authentication)}/user_fields.json`,
          method: HttpMethod.GET,
          authentication: getZendeskAuthentication(authentication),
        });

        const defs = (fieldsResponse.body as { user_fields: Array<{ id: number; key: string; type: string }> }).user_fields;
        const mapped: Record<string, unknown> = {};
        for (const [propKey, value] of Object.entries(user_fields)) {
          if (value === undefined || value === null || value === '') continue;
          const key = propKey.startsWith('field_') ? propKey.substring(6) : propKey;
          const def = defs.find(d => d.key === key);
          if (!def) continue;
          let formatted: unknown = value;
          if (def.type === 'date' && typeof value === 'string') {
            formatted = new Date(value).toISOString();
          }
          mapped[def.key] = formatted;
        }
        if (Object.keys(mapped).length > 0) {
          user.user_fields = mapped;
        }
      } catch (error) {
        console.warn('Failed to process user fields:', error);
      }
    }

    if (
      identities &&
      !(
        typeof identities === 'object' &&
        !Array.isArray(identities) &&
        Object.keys(identities).length === 0
      )
    ) {
      try {
        const identitiesArray =
          typeof identities === 'string' ? JSON.parse(identities) : identities;
        if (!Array.isArray(identitiesArray)) {
          throw new Error(
            'Identities must be an array of objects with type and value properties.'
          );
        }

        for (const identity of identitiesArray) {
          if (!identity.type || !identity.value) {
            throw new Error(
              'Each identity must have both "type" and "value" properties.'
            );
          }
        }

        user.identities = identitiesArray;
      } catch (error) {
        throw new Error(
          `Invalid identities format: ${(error as Error).message}`
        );
      }
    }

    const requestBody: Record<string, unknown> = {
      user,
    };

    if (skip_verify_email) {
      requestBody.skip_verify_email = true;
    }

    try {
      const response = await httpClient.sendRequest({
        url: `${getZendeskBaseUrl(authentication)}/users.json`,
        method: HttpMethod.POST,
        headers: {
          'Content-Type': 'application/json',
        },
        authentication: getZendeskAuthentication(authentication),
        body: requestBody,
      });

      return {
        success: true,
        message: 'User created successfully',
        data: response.body,
        user_role: user.role || 'end-user',
        verification_email_sent: !skip_verify_email,
      };
    } catch (error) {
      const errorMessage = (error as Error).message;
      if (errorMessage.includes('400')) {
        throw new Error(
          'Invalid request parameters. Please check your input values and try again.'
        );
      }

      if (errorMessage.includes('401') || errorMessage.includes('403')) {
        throw new Error(
          'Authentication failed or insufficient permissions. Please check your API credentials and permissions to manage users.'
        );
      }

      if (errorMessage.includes('422')) {
        throw new Error(
          'Validation error. The email may already exist, be invalid, or required fields may be missing.'
        );
      }

      if (errorMessage.includes('429')) {
        throw new Error(
          'Rate limit exceeded. Please wait a moment before trying again.'
        );
      }

      throw new Error(`Failed to create user: ${errorMessage}`);
    }
  },
});
