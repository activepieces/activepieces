import { createAction, Property } from '@activepieces/pieces-framework';
import { propsValidation } from '@activepieces/pieces-common';
import { googleChatApiAuth, googleChatCommon } from '../common';
import { allSpacesDropdown } from '../common/props';
import { googleChatAPIService } from '../common/requests';

export const searchMessages = createAction({
  auth: googleChatApiAuth,
  name: 'searchMessages',
  classification: 'SEARCH',
  displayName: 'Search Messages',
  description: 'Find messages in a space that contain a keyword.',
  audience: 'both',
  aiMetadata: {
    description: 'Reads the oldest messages in a given Google Chat space and returns those whose text contains the supplied keyword (case-insensitive substring match), with an optional limit on how many messages are read. Use to find messages mentioning a term within one space; note it scans only the oldest messages, up to that limit, not the full space history. Read-only and idempotent.',
    idempotent: true,
  },
  props: {
    spaceId: allSpacesDropdown({ refreshers: ['auth'], required: true }),
    keyword: Property.ShortText({
      displayName: 'Keyword',
      description: 'At least 2 characters. Capital letters do not matter.',
      placeholder: 'invoice',
      required: true,
    }),
    limit: Property.Number({
      displayName: 'Messages to Check',
      description: 'How many messages to look through, oldest first. Up to 1,000.',
      required: false,
      defaultValue: 50,
    }),
  },
  propertyGroups: [
    {
      key: 'search',
      display: 'section',
      label: 'Search',
      icon: 'filter',
      props: ['spaceId', 'keyword', 'limit'],
    },
  ],
  async run({ auth, propsValue }) {
    await propsValidation.validateZod(propsValue, googleChatCommon.searchMessagesSchema);

    const { spaceId, keyword, limit } = propsValue;

    const response = await googleChatAPIService.listMessages(
      auth.access_token,
      spaceId as string,
      limit
    );

    const messages = response.messages || [];

    const filtered = messages.filter((msg: any) =>
      msg.text?.toLowerCase().includes(keyword.toLowerCase())
    );

    return filtered;
  },
});
