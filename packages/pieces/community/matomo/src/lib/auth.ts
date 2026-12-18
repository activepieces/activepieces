import {
  PieceAuth,
  Property,
} from '@activepieces/pieces-framework';
import * as z from 'zod/mini'
import { propsValidation } from '@activepieces/pieces-common';
import { getVersion } from './api';

export type MatomoAuthType = {
  tokenAuth: string;
  domain: string;
  siteId: string;
};

const description = `Connect your Matomo instance.

1. **Matomo URL**: the address you open Matomo at.
2. **Auth Token**: in Matomo, go to **Administration > Personal > Security** and click **Create new token**.
3. **Site ID**: go to **Administration > Websites > Manage**; the ID is shown under each site name.`;

export const matomoAuth = PieceAuth.CustomAuth({
  description: description,
  props: {
    domain: Property.ShortText({
      displayName: 'Matomo URL',
      description: 'The address you open Matomo at.',
      placeholder: 'https://matomo.example.com',
      required: true,
    }),
    tokenAuth: PieceAuth.SecretText({
      displayName: 'Auth Token',
      description: 'Created under Administration > Personal > Security.',
      required: true,
    }),
    siteId: Property.ShortText({
      displayName: 'Site ID',
      description: 'Shown under each site name in Administration > Websites > Manage.',
      placeholder: '1',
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
        error: e instanceof Error ? e.message : 'Could not connect to Matomo.',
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

  const response = await getVersion(auth);
  if (response.success !== true) {
    throw new Error(
      'Authentication failed. Please check your setup and try again.'
    );
  }
};
