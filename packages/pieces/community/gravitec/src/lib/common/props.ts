import { Property } from '@activepieces/pieces-framework';

export const gravitecProps = {
  token: ({ description }: { description: string }) =>
    Property.ShortText({
      displayName: 'Subscriber Token',
      description: `${description} The token is the ID Gravitec gives a browser when a visitor subscribes to your pushes. The Gravitec JavaScript on your site can read it, so your site can save it with the visitor's account or form entry. It is case-sensitive.`,
      required: true,
    }),
};
