import { createCustomApiCallAction, toFailsafeOutput } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { microsoft365PlannerAuth } from '../auth';
import { microsoft365PlannerClient } from '../common/client';
import type { Microsoft365PlannerAuthValue } from '../common/types';

const base = createCustomApiCallAction({
  auth: microsoft365PlannerAuth,
  baseUrl: (auth) => (auth ? `${microsoft365PlannerClient.baseUrl({ auth })}/v1.0/` : ''),
  authMapping: async (auth) => ({ Authorization: `Bearer ${auth.access_token}` }),
  props: {
    url: {
      description:
        'Full URL, or a path relative to Microsoft Graph /v1.0. Other hosts are called without your Microsoft token.',
      placeholder: '/me/planner/tasks',
    },
  },
});

const baseWithoutToken = createCustomApiCallAction({
  auth: microsoft365PlannerAuth,
  baseUrl: (auth) => (auth ? `${microsoft365PlannerClient.baseUrl({ auth })}/v1.0/` : ''),
});

export const microsoft365PlannerCustomApiCall = createAction({
  auth: microsoft365PlannerAuth,
  name: 'custom_api_call',
  displayName: base.displayName,
  description: 'Call any Microsoft Graph endpoint that your connection has permission for.',
  audience: 'human',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Sends a raw request to Microsoft Graph for Planner endpoints the other actions do not cover, limited to the permissions of the connection. The token is sent only to the Microsoft Graph host of the connection cloud; a full URL on another host is called without it. Returns the status, headers and body. Can change data depending on the method.',
    idempotent: false,
  },
  props: base.props,
  propertyGroups: base.propertyGroups,
  errorHandlingOptions: base.errorHandlingOptions,
  async run(context) {
    const target = targetOf({ auth: context.auth, url: readUrl(context.propsValue) });
    if (target === 'insecure-graph') {
      const error = new Error(
        `Use a path such as /me/planner/tasks, or a full URL under ${microsoft365PlannerClient.baseUrl({ auth: context.auth })}. Your Microsoft token is only sent over https.`
      );
      if (context.propsValue.failsafe) {
        return toFailsafeOutput({ error, requestBody: undefined });
      }
      throw error;
    }
    return target === 'graph' ? base.run(context) : baseWithoutToken.run(context);
  },
});

function readUrl(propsValue: unknown): string {
  if (typeof propsValue !== 'object' || propsValue === null || !('url' in propsValue)) {
    return '';
  }
  const field = propsValue.url;
  if (typeof field !== 'object' || field === null || !('url' in field)) {
    return '';
  }
  return typeof field.url === 'string' ? field.url : '';
}

function targetOf({ auth, url }: { auth: Microsoft365PlannerAuthValue; url: string }): RequestTarget {
  const isFullUrl = url.startsWith('http://') || url.startsWith('https://');
  if (!isFullUrl) {
    return 'graph';
  }
  if (!URL.canParse(url)) {
    return 'other-host';
  }
  const target = new URL(url);
  const graphOrigins = microsoft365PlannerClient.origins({ auth });
  if (graphOrigins.includes(target.origin)) {
    return 'graph';
  }
  return graphOrigins.some((origin) => new URL(origin).hostname === target.hostname)
    ? 'insecure-graph'
    : 'other-host';
}

type RequestTarget = 'graph' | 'insecure-graph' | 'other-host';
