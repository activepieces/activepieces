import { createAction, Property } from '@activepieces/pieces-framework';
import {
  HttpMethod,
  httpClient,
} from '@activepieces/pieces-common';
import { zendeskAuth } from '../auth';
import { getZendeskAuthentication, getZendeskBaseUrl } from '../common/client';
import { groupIdDropdown } from '../common/props';
import { createOrganizationOutputSchema } from '../output-schemas';

export const createOrganizationAction = createAction({
  auth: zendeskAuth,
  name: 'create-organization',
  outputSchema: createOrganizationOutputSchema,
  classification: 'WRITE',
  displayName: 'Create Organization',
  description: 'Create a new organization record.',
  audience: 'human',
  aiMetadata: { description: 'Creates a new organization in Zendesk; the organization name is required and must be unique. Use to onboard a new company or account, optionally setting domain names, tags, group, shared-ticket/comment visibility, and custom organization fields. Not idempotent: each call creates a distinct organization, and a duplicate name will fail validation.', idempotent: false },
  props: {
    name: Property.ShortText({
      displayName: 'Organization Name',
      description: 'Must be unique.',
      placeholder: 'Acme Inc',
      required: true,
    }),
    external_id: Property.ShortText({
      displayName: 'External ID',
      description: 'Your own ID, to link it to another system.',
      required: false,
    }),
    group_id: groupIdDropdown,
    details: Property.LongText({
      displayName: 'Details',
      description: 'Shown to agents on the organization.',
      required: false,
    }),
    notes: Property.LongText({
      displayName: 'Notes',
      description: 'Internal notes for agents.',
      required: false,
    }),
    domain_names: Property.Array({
      displayName: 'Domain Names',
      description: 'Users with these email domains join it.',
      required: false,
    }),
    tags: Property.Array({
      displayName: 'Tags',
      required: false,
    }),
    shared_tickets: Property.Checkbox({
      displayName: 'Shared Tickets',
      description: "Members can see each other's tickets.",
      required: false,
    }),
    shared_comments: Property.Checkbox({
      displayName: 'Shared Comments',
      description: "Members can see each other's comments.",
      required: false,
    }),
    organization_fields: Property.DynamicProperties({
      auth: zendeskAuth,
      displayName: 'Organization Fields',
      description: 'Values for your custom organization fields.',
      advanced: true,
      required: false,
      refreshers: ['auth'],
      props: async ({ auth }) => {
        if (!auth) {
          return {};
        }

        try {
          const authentication = auth;
          const response = await httpClient.sendRequest({
            url: `${getZendeskBaseUrl(authentication)}/organization_fields.json`,
            method: HttpMethod.GET,
            authentication: getZendeskAuthentication(authentication),
          });

          const fields = (response.body as { organization_fields: Array<{
            id: number;
            key: string;
            title: string;
            description?: string;
            type: string;
            active: boolean;
            custom_field_options?: Array<{ name: string; value: string }>;
            regexp_for_validation?: string;
          }> }).organization_fields;

          const dynamicProps: Record<string, any> = {};

          for (const field of fields) {
            if (!field.active) continue;

            const fieldKey = `field_${field.key}`;
            const displayName = field.title;
            const description = field.description || `Custom ${field.type} field`;

            switch (field.type) {
              case 'dropdown':
                if (field.custom_field_options && field.custom_field_options.length > 0) {
                  dynamicProps[fieldKey] = Property.StaticDropdown({
                    displayName,
                    description,
                    required: false,
                    options: {
                      disabled: false,
                      placeholder: `Select ${displayName}`,
                      options: field.custom_field_options.map(option => ({
                        label: option.name,
                        value: option.value,
                      })),
                    },
                  });
                }
                break;
              case 'multiselect':
                if (field.custom_field_options && field.custom_field_options.length > 0) {
                  dynamicProps[fieldKey] = Property.StaticMultiSelectDropdown({
                    displayName,
                    description,
                    required: false,
                    options: {
                      options: field.custom_field_options.map(option => ({
                        label: option.name,
                        value: option.value,
                      })),
                    },
                  });
                }
                break;
              case 'text':
                dynamicProps[fieldKey] = Property.ShortText({
                  displayName,
                  description,
                  required: false,
                });
                break;
              case 'textarea':
                dynamicProps[fieldKey] = Property.LongText({
                  displayName,
                  description,
                  required: false,
                });
                break;
              case 'integer':
              case 'decimal':
                dynamicProps[fieldKey] = Property.Number({
                  displayName,
                  description,
                  required: false,
                });
                break;
              case 'date':
                dynamicProps[fieldKey] = Property.DateTime({
                  displayName,
                  description,
                  required: false,
                });
                break;
              case 'checkbox':
                dynamicProps[fieldKey] = Property.Checkbox({
                  displayName,
                  description,
                  required: false,
                });
                break;
              case 'regexp':
                dynamicProps[fieldKey] = Property.ShortText({
                  displayName,
                  description: `${description}${field.regexp_for_validation ? ` (Pattern: ${field.regexp_for_validation})` : ''}`,
                  required: false,
                });
                break;
              default:
                dynamicProps[fieldKey] = Property.ShortText({
                  displayName,
                  description: `${description} (${field.type})`,
                  required: false,
                });
            }
          }

          return dynamicProps;
        } catch (error) {
          console.warn('Failed to load organization fields:', error);
          return {};
        }
      },
    }),
  },
  propertyGroups: [
    {
      key: 'organization',
      display: 'section',
      label: 'Organization',
      icon: 'users',
      props: ['name', 'external_id', 'group_id', 'details', 'notes'],
    },
    {
      key: 'tags',
      display: 'section',
      label: 'Domains and Tags',
      icon: 'tag',
      props: ['domain_names', 'tags'],
    },
    {
      key: 'sharing',
      display: 'section',
      label: 'Sharing',
      icon: 'sliders',
      props: ['shared_tickets', 'shared_comments'],
    },
  ],

  async run({ propsValue, auth }) {
    const authentication = auth;
    const {
      name,
      details,
      notes,
      external_id,
      group_id,
      domain_names,
      tags,
      organization_fields,
      shared_tickets,
      shared_comments,
    } = propsValue;

    const organization: Record<string, unknown> = {
      name: name.trim(),
    };

    const optionalParams = {
      details,
      notes,
      external_id,
      group_id,
      domain_names,
      tags,
      shared_tickets,
      shared_comments,
    };

    for (const [key, value] of Object.entries(optionalParams)) {
      if (value !== null && value !== undefined && value !== '') {
        organization[key] = value;
      }
    }

    if (organization_fields && typeof organization_fields === 'object') {
      try {
        const fieldsResponse = await httpClient.sendRequest({
          url: `${getZendeskBaseUrl(authentication)}/organization_fields.json`,
          method: HttpMethod.GET,
          authentication: getZendeskAuthentication(authentication),
        });

        const fieldDefinitions = (fieldsResponse.body as { organization_fields: Array<{
          id: number;
          key: string;
          type: string;
        }> }).organization_fields;

        const orgFieldsObj: Record<string, any> = {};

        for (const [propKey, value] of Object.entries(organization_fields)) {
          if (value !== null && value !== undefined && value !== '') {
            const fieldKey = propKey.startsWith('field_') ? propKey.substring(6) : propKey;
            
            const fieldDef = fieldDefinitions.find(f => f.key === fieldKey);
            if (fieldDef) {
              let formattedValue = value;
              if (fieldDef.type === 'date' && value) {
                formattedValue = new Date(value as string).toISOString().split('T')[0];
              }
              
              orgFieldsObj[fieldDef.key] = formattedValue;
            }
          }
        }

        if (Object.keys(orgFieldsObj).length > 0) {
          organization.organization_fields = orgFieldsObj;
        }
      } catch (error) {
        console.warn('Failed to process organization fields:', error);
      }
    }

    try {
      const response = await httpClient.sendRequest({
        url: `${getZendeskBaseUrl(authentication)}/organizations.json`,
        method: HttpMethod.POST,
        headers: {
          'Content-Type': 'application/json',
        },
        authentication: getZendeskAuthentication(authentication),
        body: {
          organization,
        },
      });

      return {
        success: true,
        message: 'Organization created successfully',
        data: response.body,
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
          'Authentication failed or insufficient permissions. Please check your API credentials and permissions to manage organizations.'
        );
      }

      if (errorMessage.includes('422')) {
        throw new Error(
          'Validation error. The organization name may already exist or be invalid. Organization names must be unique and cannot be empty.'
        );
      }

      if (errorMessage.includes('429')) {
        throw new Error(
          'Rate limit exceeded. Please wait a moment before trying again.'
        );
      }

      throw new Error(`Failed to create organization: ${errorMessage}`);
    }
  },
});
