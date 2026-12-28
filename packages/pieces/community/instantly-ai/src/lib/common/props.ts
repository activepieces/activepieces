import { HttpMethod, QueryParams } from '@activepieces/pieces-common';
import { DropdownOption, Property } from '@activepieces/pieces-framework';
import { makeRequest } from './client';
import { instantlyAiAuth } from '../auth';

export const listId = ({ required, description }: DropdownParams) =>
  Property.Dropdown({
    auth: instantlyAiAuth,
    displayName: 'List',
    description,
    refreshers: [],
    required,
    options: async ({ auth }) => {
      if (!auth) {
        return {
          disabled: true,
          options: [],
          placeholder: 'Please connect your account first.',
        };
      }

      const options: DropdownOption<string>[] = [];

      let startingAfter: string | undefined = undefined;
      let hasMore = true;

      do {
        const qs: QueryParams = {
          limit: '100',
        };

        if (startingAfter) qs['starting_after'] = startingAfter;

        const response = (await makeRequest({
          endpoint: 'lead-lists',
          method: HttpMethod.GET,
          apiKey: auth,
          queryParams: qs,
        })) as {
          next_starting_after?: string;
          items: { id: string; name: string }[];
        };

        const items = response.items || [];
        for (const item of items) {
          options.push({ label: item.name, value: item.id });
        }

        startingAfter = response.next_starting_after;
        hasMore = !!startingAfter && items.length > 0;
      } while (hasMore);

      if (options.length === 0) {
        return {
          disabled: false,
          options: [],
          placeholder: 'No lists found. Create one in Instantly first.',
        };
      }

      return {
        disabled: false,
        options,
      };
    },
  });

export const campaignId = ({ required, description }: DropdownParams) =>
  Property.Dropdown({
    auth: instantlyAiAuth,
    displayName: 'Campaign',
    description,
    refreshers: [],
    required,
    options: async ({ auth }) => {
      if (!auth) {
        return {
          disabled: true,
          options: [],
          placeholder: 'Please connect your account first.',
        };
      }

      const options: DropdownOption<string>[] = [];

      let startingAfter: string | undefined = undefined;
      let hasMore = true;

      do {
        const qs: QueryParams = {
          limit: '100',
        };

        if (startingAfter) qs['starting_after'] = startingAfter;

        const response = (await makeRequest({
          endpoint: 'campaigns',
          method: HttpMethod.GET,
          apiKey: auth,
          queryParams: qs,
        })) as {
          next_starting_after?: string;
          items: { id: string; name: string }[];
        };

        const items = response.items || [];
        for (const item of items) {
          options.push({ label: item.name, value: item.id });
        }

        startingAfter = response.next_starting_after;
        hasMore = !!startingAfter && items.length > 0;
      } while (hasMore);

      if (options.length === 0) {
        return {
          disabled: false,
          options: [],
          placeholder: 'No campaigns found. Create one in Instantly first.',
        };
      }

      return {
        disabled: false,
        options,
      };
    },
  });

export const leadId = ({ required, description }: DropdownParams) =>
  Property.Dropdown({
    auth: instantlyAiAuth,
    displayName: 'Lead',
    description,
    refreshers: [],
    required,
    options: async ({ auth }) => {
      if (!auth) {
        return {
          disabled: true,
          options: [],
          placeholder: 'Please connect your account first.',
        };
      }

      const options: DropdownOption<string>[] = [];

      let startingAfter: string | undefined = undefined;
      let hasMore = true;

      do {
        const body: Record<string, unknown> = {
          limit: 100,
        };

        if (startingAfter) body['starting_after'] = startingAfter;

        const response = (await makeRequest({
          endpoint: 'leads/list',
          method: HttpMethod.POST,
          apiKey: auth,
          body,
        })) as {
          next_starting_after?: string;
          items: {
            id: string;
            email?: string;
            first_name?: string;
            last_name?: string;
          }[];
        };

        const items = response.items || [];
        for (const item of items) {
          options.push({
            label: leadLabel({
              id: item.id,
              email: item.email,
              firstName: item.first_name,
              lastName: item.last_name,
            }),
            value: item.id,
          });
        }

        startingAfter = response.next_starting_after;
        hasMore = !!startingAfter && items.length > 0;
      } while (hasMore);

      if (options.length === 0) {
        return {
          disabled: false,
          options: [],
          placeholder: 'No leads found. Add one in Instantly first.',
        };
      }

      return {
        disabled: false,
        options,
      };
    },
  });

function leadLabel({
  id,
  email,
  firstName,
  lastName,
}: {
  id: string;
  email?: string;
  firstName?: string;
  lastName?: string;
}): string {
  const name = [firstName, lastName].filter(Boolean).join(' ');
  if (name && email) return `${name} (${email})`;
  return name || email || id;
}

type DropdownParams = { required: boolean; description?: string };
