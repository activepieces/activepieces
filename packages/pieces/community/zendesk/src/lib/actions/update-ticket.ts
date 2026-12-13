import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import {
  HttpMethod,
  httpClient,
} from '@activepieces/pieces-common';
import { zendeskAuth } from '../auth';
import { getZendeskAuthentication, getZendeskBaseUrl } from '../common/client';
import {
  organizationIdDropdown,
  ticketIdDropdown,
  groupIdDropdown,
  brandIdDropdown,
  problemTicketIdDropdown,
} from '../common/props';
import { updateTicketOutputSchema } from '../output-schemas';

export const updateTicketAction = createAction({
  auth: zendeskAuth,
  name: 'update-ticket',
  outputSchema: updateTicketOutputSchema,
  classification: 'WRITE',
  displayName: 'Update Ticket',
  description: "Change a ticket's fields or status, or add a comment.",
  audience: 'human',
  aiMetadata: { description: 'Updates an existing ticket identified by ticket ID, changing fields such as subject, status, priority, type, assignee, organization, tags, due date, or custom fields. Use to advance or edit a ticket already created. Two effects to note: setting the tags array REPLACES all existing tags (use Add Tag to Ticket to append), and supplying a comment body APPENDS a new comment on each call, so repeated calls with a comment are not idempotent; field-only updates are effectively idempotent. At least one field must be provided.', idempotent: false },
  propertyGroups: [
    {
      key: 'ticket',
      display: 'section',
      label: 'Ticket',
      icon: 'inbox',
      props: ['changes_info', 'ticket_id', 'subject'],
    },
    {
      key: 'message',
      display: 'section',
      label: 'Comment',
      icon: 'text',
      props: ['comment_body', 'comment_html_body', 'comment_public'],
    },
    {
      key: 'people',
      display: 'section',
      label: 'People',
      icon: 'users',
      props: ['requester_email', 'assignee_email', 'group_id', 'collaborator_emails', 'follower_emails'],
    },
    {
      key: 'details',
      display: 'section',
      label: 'Details',
      icon: 'tag',
      props: ['priority', 'type', 'status', 'custom_status_id', 'tags'],
    },
    {
      key: 'collision',
      display: 'section',
      label: 'Conflict Check',
      icon: 'sliders',
      props: ['safe_update', 'updated_stamp'],
    },
  ],
  props: {
    changes_info: Property.MarkDown({
      value: 'Fields left empty keep their current value. Custom checkbox fields are always saved.',
      variant: MarkdownVariant.INFO,
    }),
    ticket_id: ticketIdDropdown,
    subject: Property.ShortText({
      displayName: 'Subject',
      required: false,
    }),
    comment_body: Property.LongText({
      displayName: 'Comment',
      description: 'Plain text. Adds a comment to the ticket.',
      required: false,
    }),
    comment_html_body: Property.LongText({
      displayName: 'HTML Comment',
      description: 'Sent instead of Comment when both are set.',
      required: false,
    }),
    comment_public: Property.Checkbox({
      displayName: 'Public Comment',
      description: 'Off: an internal note the requester cannot see.',
      required: false,
    }),
    requester_email: Property.ShortText({
      displayName: 'Requester Email',
      description: 'Email of the new requester.',
      placeholder: 'customer@example.com',
      required: false,
    }),
    assignee_email: Property.ShortText({
      displayName: 'Assignee Email',
      description: 'Agent who works the ticket.',
      placeholder: 'agent@example.com',
      required: false,
    }),
    group_id: groupIdDropdown,
    collaborator_emails: Property.Array({
      displayName: 'Collaborator Emails',
      description: 'Replaces everyone copied. Unknown emails are skipped.',
      required: false,
    }),
    follower_emails: Property.Array({
      displayName: 'Follower Emails',
      description: 'Replaces the followers. Unknown emails are skipped.',
      required: false,
    }),
    priority: Property.StaticDropdown({
      displayName: 'Priority',
      required: false,
      width: 'half',
      options: {
        disabled: false,
        placeholder: 'Select priority',
        options: [
          { label: 'Low', value: 'low' },
          { label: 'Normal', value: 'normal' },
          { label: 'High', value: 'high' },
          { label: 'Urgent', value: 'urgent' },
        ],
      },
    }),
    type: Property.StaticDropdown({
      displayName: 'Type',
      required: false,
      width: 'half',
      options: {
        disabled: false,
        placeholder: 'Select type',
        options: [
          { label: 'Problem', value: 'problem' },
          { label: 'Incident', value: 'incident' },
          { label: 'Question', value: 'question' },
          { label: 'Task', value: 'task' },
        ],
      },
    }),
    status: Property.StaticDropdown({
      displayName: 'Status',
      required: false,
      options: {
        disabled: false,
        placeholder: 'Select status',
        options: [
          { label: 'New', value: 'new' },
          { label: 'Open', value: 'open' },
          { label: 'Pending', value: 'pending' },
          { label: 'Hold', value: 'hold' },
          { label: 'Solved', value: 'solved' },
          { label: 'Closed', value: 'closed' },
        ],
      },
    }),
    custom_status_id: Property.Number({
      displayName: 'Custom Status ID',
      description: 'ID of one of your custom ticket statuses.',
      required: false,
    }),
    tags: Property.Array({
      displayName: 'Tags',
      description: 'Replaces every tag. To keep them, use Add Tag to Ticket.',
      required: false,
    }),
    safe_update: Property.Checkbox({
      displayName: 'Check for Conflicts',
      description: 'Fails if the ticket changed after Last Updated At.',
      required: false,
    }),
    updated_stamp: Property.ShortText({
      displayName: 'Last Updated At',
      description: "The ticket's updated_at value from an earlier step.",
      placeholder: '2024-01-15T10:30:00Z',
      required: false,
    }),
    organization_id: organizationIdDropdown({ required: false }),
    brand_id: brandIdDropdown,
    problem_id: problemTicketIdDropdown,
    external_id: Property.ShortText({
      displayName: 'External ID',
      description: 'Your own ID, to link this ticket to another system.',
      required: false,
      advanced: true,
    }),
    due_at: Property.DateTime({
      displayName: 'Due Date',
      description: 'Only used when Type is Task.',
      required: false,
      advanced: true,
    }),
    forum_topic_id: Property.Number({
      displayName: 'Forum Topic ID',
      description: 'Help Center topic linked to this ticket.',
      required: false,
      advanced: true,
    }),
    custom_fields: Property.DynamicProperties({
      auth: zendeskAuth,
      displayName: 'Custom Fields',
      description: 'Values for your custom ticket fields.',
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
            url: `${getZendeskBaseUrl(authentication)}/ticket_fields.json`,
            method: HttpMethod.GET,
            authentication: getZendeskAuthentication(authentication),
          });

          const fields = (response.body as { ticket_fields: Array<{
            id: number;
            key: string;
            title: string;
            description?: string;
            type: string;
            active: boolean;
            removable?: boolean;
            custom_field_options?: Array<{ name: string; value: string }>;
            regexp_for_validation?: string;
          }> }).ticket_fields;

          const skipSystemTypes = new Set([
            'subject',
            'description',
            'priority',
            'status',
            'tickettype',
            'group',
            'assignee',
          ]);

          const dynamicProps: Record<string, any> = {};

          for (const field of fields) {
            if (!field.active) continue;
            if (skipSystemTypes.has(field.type)) continue;

            const fieldKey = `field_${field.key ?? `custom_field_${field.id}`}`;
            const displayName = field.title;
            const description = field.description || `Custom ${field.type} field`;

            switch (field.type) {
              case 'tagger':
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
          console.warn('Failed to load ticket fields:', error);
          return {};
        }
      },
    }),
  },
  async run({ propsValue, auth }) {
    const authentication = auth;
    const {
      ticket_id,
      subject,
      comment_body,
      comment_html_body,
      comment_public,
      assignee_email,
      priority,
      type,
      status,
      tags,
      organization_id,
      group_id,
      external_id,
      due_at,
      custom_fields,
      custom_status_id,
      forum_topic_id,
      collaborator_emails,
      follower_emails,
      requester_email,
      safe_update,
      updated_stamp,
      brand_id,
      problem_id,
    } = propsValue;

    const resolveUserByEmail = async (email: string) => {
      try {
        const response = await httpClient.sendRequest({
          url: `${getZendeskBaseUrl(authentication)}/users/search.json?query=email:${encodeURIComponent(
            email
          )}`,
          method: HttpMethod.GET,
          authentication: getZendeskAuthentication(authentication),
        });

        const users = (response.body as { users: Array<{ id: number }> }).users;
        return users.length > 0 ? users[0].id : null;
      } catch (error) {
        console.warn(
          `Warning: Could not resolve user with email ${email}:`,
          (error as Error).message
        );
        return null;
      }
    };

    const ticket: Record<string, unknown> = {};

    if (comment_body || comment_html_body) {
      const comment: Record<string, unknown> = {};
      if (comment_html_body) {
        comment.html_body = comment_html_body;
      } else if (comment_body) {
        comment.body = comment_body;
      }

      if (comment_public !== undefined) {
        comment.public = comment_public;
      }

      ticket.comment = comment;
    }

    if (assignee_email) {
      const assigneeId = await resolveUserByEmail(assignee_email);
      if (assigneeId) {
        ticket.assignee_id = assigneeId;
      } else {
        throw new Error(`Could not find agent with email: ${assignee_email}`);
      }
    }

    if (requester_email) {
      const requesterId = await resolveUserByEmail(requester_email);
      if (requesterId) {
        ticket.requester_id = requesterId;
      } else {
        throw new Error(`Could not find user with email: ${requester_email}`);
      }
    }

    if (
      collaborator_emails &&
      Array.isArray(collaborator_emails) &&
      collaborator_emails.length > 0
    ) {
      const collaboratorIds = [];
      for (const email of collaborator_emails) {
        const collaboratorId = await resolveUserByEmail(email as string);
        if (collaboratorId) {
          collaboratorIds.push(collaboratorId);
        }
      }
      if (collaboratorIds.length > 0) {
        ticket.collaborator_ids = collaboratorIds;
      }
    }

    if (
      follower_emails &&
      Array.isArray(follower_emails) &&
      follower_emails.length > 0
    ) {
      const followerIds = [];
      for (const email of follower_emails) {
        const followerId = await resolveUserByEmail(email as string);
        if (followerId) {
          followerIds.push(followerId);
        }
      }
      if (followerIds.length > 0) {
        ticket.follower_ids = followerIds;
      }
    }

    if (safe_update) {
      if (!updated_stamp) {
        throw new Error('Updated Timestamp is required when Safe Update is enabled');
      }
      ticket.safe_update = true;
      ticket.updated_stamp = updated_stamp;
    }

    const optionalParams = {
      subject,
      priority,
      type,
      status,
      tags,
      organization_id,
      group_id,
      external_id,
      due_at,
      custom_status_id,
      brand_id,
      forum_topic_id,
      problem_id,
    };

    for (const [key, value] of Object.entries(optionalParams)) {
      if (value !== null && value !== undefined && value !== '' && !(Array.isArray(value) && value.length === 0)) {
        ticket[key] = value;
      }
    }

    if (custom_fields && typeof custom_fields === 'object') {
      try {
        const fieldsResponse = await httpClient.sendRequest({
          url: `${getZendeskBaseUrl(authentication)}/ticket_fields.json`,
          method: HttpMethod.GET,
          authentication: getZendeskAuthentication(authentication),
        });

        const fieldDefinitions = (fieldsResponse.body as { ticket_fields: Array<{
          id: number;
          key: string;
          type: string;
        }> }).ticket_fields;

        const customFieldsArray: Array<{ id: number; value: unknown }> = [];
        for (const [propKey, value] of Object.entries(custom_fields)) {
          if (value === undefined || value === null || value === '') continue;
          if (Array.isArray(value) && value.length === 0) continue;
          const fieldKey = propKey.startsWith('field_') ? propKey.substring(6) : propKey;
          const def = fieldDefinitions.find(f => (f.key ?? `custom_field_${f.id}`) === fieldKey || f.key === fieldKey);
          if (!def) continue;

          let formattedValue: unknown = value;
          if (def.type === 'date' && typeof value === 'string') {
            formattedValue = new Date(value).toISOString().split('T')[0];
          }
          customFieldsArray.push({ id: def.id, value: formattedValue });
        }

        if (customFieldsArray.length > 0) {
          ticket.custom_fields = customFieldsArray;
        }
      } catch (error) {
        console.warn('Failed to process custom fields:', error);
      }
    }

    if (Object.keys(ticket).length === 0) {
      throw new Error(
        'No fields provided to update. Please specify at least one field to modify.'
      );
    }

    try {
      const response = await httpClient.sendRequest({
        url: `${getZendeskBaseUrl(authentication)}/tickets/${ticket_id}.json`,
        method: HttpMethod.PUT,
        headers: {
          'Content-Type': 'application/json',
        },
        authentication: getZendeskAuthentication(authentication),
        body: {
          ticket,
        },
      });

      return {
        success: true,
        message: 'Ticket updated successfully',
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
          'Authentication failed. Please check your API credentials and permissions.'
        );
      }

      if (errorMessage.includes('404')) {
        throw new Error(
          `Ticket with ID ${ticket_id} not found. Please verify the ticket ID.`
        );
      }

      if (errorMessage.includes('409')) {
        throw new Error(
          'Update conflict detected. The ticket was modified by another user. Please fetch the latest ticket data and try again.'
        );
      }

      if (errorMessage.includes('422')) {
        throw new Error(
          'Validation error. Please check that all field values are valid.'
        );
      }

      if (errorMessage.includes('429')) {
        throw new Error(
          'Rate limit exceeded. Please wait a moment before trying again.'
        );
      }

      throw new Error(`Failed to update ticket: ${errorMessage}`);
    }
  },
});
