import { propsValidation } from '@activepieces/pieces-common';
import { PieceAuth, Property } from '@activepieces/pieces-framework';
import * as z from 'zod/mini';
import { matomoApi } from './api';

const description = `
Authenticate with Matomo.

Your Matomo domain is the address you open Matomo at, e.g. https://matomo.example.com

Create a Token Auth in Matomo under Administration > Personal > Security > Auth tokens. Its user needs at least view access to the site.

Your Site ID can be found in Matomo under Administration > Websites > Manage.
`;

export const matomoAuth = PieceAuth.CustomAuth({
  description: description,
  props: {
    domain: Property.ShortText({
      displayName: 'Matomo Domain',
      description: 'The address you open Matomo at: https://matomo.example.com',
      required: true,
    }),
    tokenAuth: PieceAuth.SecretText({
      displayName: 'Token Auth',
      description: 'The Token Auth key from your Matomo account',
      required: true,
    }),
    siteId: Property.ShortText({
      displayName: 'Site ID',
      description:
        'The site this connection uses unless an action picks another one. Site IDs are on the Websites > Manage page.',
      required: true,
    }),
  },
  validate: async ({ auth }) => {
    try {
      await validateAuth(auth);
      return {
        valid: true,
      };
    } catch (e) {
      return {
        valid: false,
        error: e instanceof Error ? e.message : String(e),
      };
    }
  },
  required: true,
});

const validateAuth = async (auth: MatomoAuthType) => {
  await propsValidation.validateZod(auth, {
    domain: z.string().check(z.url()),
    tokenAuth: z.string().check(z.regex(/^[a-zA-Z0-9]+$/)),
    siteId: z.string().check(z.regex(/^[0-9]+$/)),
  });

  await matomoApi.checkConnection({ auth });
};

export type MatomoAuthType = {
  tokenAuth: string;
  domain: string;
  siteId: string;
};
