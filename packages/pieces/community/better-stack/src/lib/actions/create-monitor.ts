import { HttpMethod } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { betterStackAuth } from '../auth';
import { betterStackApi } from '../common/client';
import { betterStackProps } from '../common/props';

export const createMonitorAction = createAction({
  auth: betterStackAuth,
  name: 'create_monitor',
  displayName: 'Create Monitor',
  description: 'Start checking a website or host and alert when it goes down',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Creates an uptime monitor for a URL or host in Better Stack: an HTTP status, keyword, ping, TCP, UDP, SMTP, POP, IMAP or DNS check. Keyword checks need a keyword, port checks need a port. Each call creates a new monitor, so a retry duplicates it.',
    idempotent: false,
  },
  props: betterStackProps.monitorFields({ forUpdate: false }),
  async run({ auth, propsValue }) {
    return betterStackApi.one({
      token: auth.secret_text,
      method: HttpMethod.POST,
      path: betterStackApi.PATHS.monitors,
      body: betterStackProps.monitorBody(propsValue),
    });
  },
});
