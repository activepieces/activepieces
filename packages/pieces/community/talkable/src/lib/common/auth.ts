import { PieceAuth, Property } from '@activepieces/pieces-framework';

const markdownDescription = `
Follow these steps:

1. **Log in to your Talkable account:** Open Talkable https://www.talkable.com/login.

2. **Enter the Talkable site slug and API key:** Go to **All site Settings** > **API Settings**, and copy Site ID and API key.
`;

export const talkableAuth = PieceAuth.CustomAuth({
  description: markdownDescription,
  props: {
    site: Property.ShortText({
      displayName: 'Talkable site ID',
      required: true,
    }),
    api_key: PieceAuth.SecretText({
      displayName: 'API key',
      required: true,
    }),
  },
  required: true,
});
