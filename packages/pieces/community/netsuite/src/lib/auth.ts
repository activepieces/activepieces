import { PieceAuth, Property } from '@activepieces/pieces-framework';

export const netsuiteAuth = PieceAuth.CustomAuth({
  required: true,
  description: [
    'Connect with NetSuite token-based authentication.',
    '',
    '1. In NetSuite, go to **Setup > Company > Enable Features > SuiteCloud** and turn on **REST Web Services** and **Token-Based Authentication**. On the **Analytics** tab, turn on **SuiteAnalytics Workbook**.',
    '2. Go to **Setup > Integration > Manage Integrations > New**, tick **Token-Based Authentication**, save, and copy the **Consumer Key** and **Consumer Secret**. From NetSuite 2027.1 you can no longer create new integrations of this kind; existing ones keep working until NetSuite ends support (planned for 2028.2).',
    '3. Go to **Setup > Users/Roles > Access Tokens > New**, pick that integration, a user and a role, save, and copy the **Token ID** and **Token Secret**. The role needs the **Log in using Access Tokens**, **REST Web Services** and **SuiteAnalytics Workbook** permissions.',
    '4. Your **Account ID** is under **Setup > Company > Company Information**.',
  ].join('\n'),
  props: {
    accountId: Property.ShortText({
      displayName: 'Account ID',
      required: true,
      description:
        'Under Setup > Company > Company Information, e.g. 1234567_SB1 for a sandbox.',
      placeholder: '1234567',
    }),
    consumerKey: Property.ShortText({
      displayName: 'Consumer Key',
      required: true,
      description: 'Shown once, when you save the integration record.',
    }),
    consumerSecret: PieceAuth.SecretText({
      displayName: 'Consumer Secret',
      required: true,
      description: 'Shown once, when you save the integration record.',
    }),
    tokenId: Property.ShortText({
      displayName: 'Token ID',
      required: true,
      description: 'Shown once, when you save the access token.',
    }),
    tokenSecret: PieceAuth.SecretText({
      displayName: 'Token Secret',
      required: true,
      description: 'Shown once, when you save the access token.',
    }),
  },
});
