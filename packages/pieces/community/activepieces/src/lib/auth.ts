import { PieceAuth, Property } from '@activepieces/pieces-framework';

const markdown = `
Connect with an API key from your Activepieces platform.

1. Open **Platform Admin → Developers → API Keys**.
2. Create a key and paste it below.

API keys are not available on the self-hosted Community Edition.
`;

export const activePieceAuth = PieceAuth.CustomAuth({
  description: markdown,
  required: true,
  props: {
    baseApiUrl: Property.ShortText({
      displayName: 'Base URL',
      description:
        "Your instance's API address. Keep the default for Activepieces Cloud.",
      placeholder: 'https://cloud.activepieces.com/api/v1',
      required: true,
      defaultValue: 'https://cloud.activepieces.com/api/v1',
    }),
    apiKey: PieceAuth.SecretText({
      displayName: 'API Key',
      description: 'Found in Platform Admin → Developers → API Keys.',
      required: true,
    }),
  },
});
