import { Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { sendpulseApiCall, SendPulseAuthProps } from './client';
import { sendpulseAuth } from './auth';

async function fetchAllMailingLists({
  auth,
}: {
  auth: SendPulseAuthProps;
}): Promise<SendpulseMailingList[]> {
  const lists: SendpulseMailingList[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const batch = await sendpulseApiCall<SendpulseMailingList[]>({
      auth,
      method: HttpMethod.GET,
      resourceUri: '/addressbooks',
      query: { limit: PAGE_SIZE, offset: page * PAGE_SIZE },
    });
    lists.push(...batch);
    if (batch.length < PAGE_SIZE) {
      break;
    }
  }
  return lists;
}

const PAGE_SIZE = 100;
const MAX_PAGES = 50;

export const mailingListDropdown = Property.Dropdown({
  auth: sendpulseAuth,
  displayName: 'Mailing List',
  description: 'The mailing list (address book) to use.',
  required: true,
  refreshers: [],
  options: async ({ auth }) => {
    if (!auth) {
      return {
        disabled: true,
        options: [],
        placeholder: 'Please connect your SendPulse account.',
      };
    }

    try {
      const lists = await fetchAllMailingLists({ auth: auth.props });

      if (!lists.length) {
        return {
          disabled: true,
          options: [],
          placeholder: 'No mailing lists found in your account.',
        };
      }

      return {
        disabled: false,
        options: lists.map((list) => ({
          label: `${list.name} (${list.status_explain})`,
          value: list.id,
        })),
      };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      return {
        disabled: true,
        options: [],
        placeholder: `Failed to load mailing lists: ${message}`,
      };
    }
  },
});

type SendpulseMailingList = {
  id: number;
  name: string;
  status_explain: string;
};
