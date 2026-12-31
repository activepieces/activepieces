import {
  PieceAuth,
  Property,
} from '@activepieces/pieces-framework';
import * as z from 'zod/mini'
import { propsValidation } from '@activepieces/pieces-common';
import { matomoApi } from './api';


const description = `Connect your Matomo instance.

1. **Matomo URL**: the address you open Matomo at, starting with http:// or https://.
2. **Auth Token**: in Matomo, go to **Administration > Personal > Security** and click **Create new token**. Matomo shows the token only once, so copy it right away. If your Matomo runs on plain http, untick **Only allow secure requests** when creating the token.
3. **Site ID**: go to **Administration > Websites > Manage**; the ID is shown under each site name.`;

export const matomoAuth = PieceAuth.CustomAuth({
  description: description,
  props: {
    domain: Property.ShortText({
      displayName: 'Matomo URL',
      description: 'The address you open Matomo at, starting with http:// or https://.',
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
        error: e instanceof Error ? e.message : 'Could not connect to Matomo. Check the URL, token and site ID.',
      };
    }
  },
  required: true,
});

const validateAuth = async (auth: MatomoAuthType) => {
  if (!/^https?:\/\//i.test(auth.domain.trim())) {
    throw new Error('Matomo URL must start with http:// or https://');
  }
  try {
    await propsValidation.validateZod({ ...auth, tokenAuth: auth.tokenAuth.trim(), siteId: auth.siteId.trim() }, {
      domain: z.string().check(z.url()),
      tokenAuth: z.string().check(z.regex(/^[a-zA-Z0-9]+$/)),
      siteId: z.string().check(z.regex(/^[0-9]+$/)),
    });
  } catch {
    throw new Error('Invalid connection details: the Matomo URL must be a full URL (https://matomo.example.com), the token must be letters and digits only, and the site ID must be a number.');
  }
  try {
    await matomoApi.call({ auth, method: 'SitesManager.getSiteFromId', idSite: auth.siteId, timeoutMs: 50000 });
  } catch (e) {
    const detail = e instanceof Error ? e.message : '';
    throw new Error(`Could not connect to Matomo with this token and site ID. ${detail}`.trim());
  }
};

export type MatomoAuthType = {
  tokenAuth: string;
  domain: string;
  siteId: string;
};
