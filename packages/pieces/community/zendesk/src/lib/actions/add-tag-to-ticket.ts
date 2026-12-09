import { createAction, Property } from '@activepieces/pieces-framework';
import {
  HttpMethod,
  httpClient,
} from '@activepieces/pieces-common';
import { zendeskAuth } from '../auth';
import { getZendeskAuthentication, getZendeskBaseUrl } from '../common/client';
import { ticketIdDropdown } from '../common/props';
import { addTagToTicketOutputSchema } from '../output-schemas';

export const addTagToTicketAction = createAction({
  auth: zendeskAuth,
  name: 'add-tag-to-ticket',
  outputSchema: addTagToTicketOutputSchema,
  classification: 'WRITE',
  displayName: 'Add Tag to Ticket',
  description: 'Apply one or more tags to a ticket.',
  audience: 'human',
  aiMetadata: { description: 'Adds one or more tags to a ticket identified by ticket ID, merging with the ticket\'s existing tags rather than replacing them (unlike Update Ticket, which overwrites the tag set). Use to label or categorize a ticket without disturbing tags already present. At least one tag is required. Effectively idempotent for tags already present (Zendesk de-duplicates), so re-running with the same tags leaves the set unchanged.', idempotent: true },
  props: {
    ticket_id: ticketIdDropdown,
    tags: Property.Array({
      displayName: 'Tags',
      description: "Added to the ticket's existing tags.",
      required: true,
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
  },
  async run({ propsValue, auth }) {
    const authentication = auth;
    const { ticket_id, tags, safe_update, updated_stamp } = propsValue;

    if (!Array.isArray(tags) || tags.length === 0) {
      throw new Error(
        'Tags array is required and must contain at least one tag.'
      );
    }

    if (safe_update && !updated_stamp) {
      throw new Error(
        'Updated Timestamp is required when Safe Update is enabled.'
      );
    }

    const body: Record<string, unknown> = {
      tags: tags,
    };

    if (safe_update && updated_stamp) {
      body.updated_stamp = updated_stamp;
      body.safe_update = 'true';
    }

    try {
      const response = await httpClient.sendRequest({
        url: `${getZendeskBaseUrl(authentication)}/tickets/${ticket_id}/tags.json`,
        method: HttpMethod.PUT,
        headers: {
          'Content-Type': 'application/json',
        },
        authentication: getZendeskAuthentication(authentication),
        body,
      });

      return {
        success: true,
        message: `Successfully added ${tags.length} tag(s) to ticket ${ticket_id}`,
        data: response.body,
        added_tags: tags,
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
          'Conflict detected. The ticket was updated since the provided timestamp. Please retry with the latest updated_at timestamp.'
        );
      }

      if (errorMessage.includes('422')) {
        throw new Error(
          'Validation error. Please check that all tag values are valid.'
        );
      }

      if (errorMessage.includes('429')) {
        throw new Error(
          'Rate limit exceeded. Please wait a moment before trying again.'
        );
      }

      throw new Error(`Failed to add tags to ticket: ${errorMessage}`);
    }
  },
});
