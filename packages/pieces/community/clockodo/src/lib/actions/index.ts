import entryActions from './entry';
import customerActions from './customer';
import projectActions from './project';
import serviceActions from './service';
import teamActions from './team';
import userActions from './user';
import absenceActions from './absence';
import clockActions from './clock';
import aiActions from './ai';
import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { clockodoAuth } from '../auth';
import { clockodoHeaders } from '../common/client';

export default [
  ...entryActions,
  ...customerActions,
  ...projectActions,
  ...serviceActions,
  ...teamActions,
  ...userActions,
  ...absenceActions,
  ...clockActions,
  ...aiActions,
  createCustomApiCallAction({
    baseUrl: () => 'https://my.clockodo.com/api',
    auth: clockodoAuth,
    authMapping: async (auth) => ({
      'X-ClockodoApiUser': (auth?.props?.email ?? '').trim(),
      'X-ClockodoApiKey': (auth?.props?.token ?? '').trim(),
      'X-Clockodo-External-Application': clockodoHeaders.identification({
        name: auth?.props?.company_name ?? '',
        email: auth?.props?.company_email ?? '',
      }),
      'Accept-Language': 'en',
    }),
  }),
];
