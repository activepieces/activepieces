import { PieceAuth, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { dittofeedClient, WORKSPACE_ID_REQUIRED } from './common/client';

function isBodyValidationError({ responseBody }: { responseBody: unknown }): boolean {
  const text = (typeof responseBody === 'string' ? responseBody : JSON.stringify(responseBody ?? '')).toLowerCase();
  if (/auth|key|unauthori[sz]ed|forbidden|token|credential|permission/.test(text)) {
    return false;
  }
  return /batch|body|required|must have|must not|minitems|validation|schema/.test(text);
}

async function validateConnection({ auth }: { auth: { apiKey: string; baseUrl: string; adminApiKey?: string; workspaceId?: string } }): Promise<{ valid: true } | { valid: false; error: string }> {
  try {
    await dittofeedClient.publicRequest({ auth, path: 'batch', body: { batch: [] }, operation: 'connection check' });
  } catch (error) {
    const status = error instanceof Error ? Reflect.get(error, 'status') : undefined;
    const responseBody: unknown = error instanceof Error ? Reflect.get(error, 'responseBody') : undefined;
    if (status !== 400 || !isBodyValidationError({ responseBody })) {
      return { valid: false, error: error instanceof Error ? error.message : 'Could not reach Dittofeed.' };
    }
  }
  if (auth.adminApiKey?.trim() && !auth.workspaceId?.trim()) {
    return { valid: false, error: WORKSPACE_ID_REQUIRED };
  }
  if (auth.adminApiKey?.trim()) {
    try {
      await dittofeedClient.adminRequest({ auth, method: HttpMethod.GET, path: 'subscription-groups', operation: 'admin key check' });
    } catch (error) {
      return { valid: false, error: error instanceof Error ? `Write key works, but the Admin API Key failed: ${error.message}` : 'Admin API Key check failed.' };
    }
  }
  return { valid: true };
}

export const dittofeedAuth = PieceAuth.CustomAuth({
  description: 'Find the Public Write Key, Admin API Key and Workspace ID in Dittofeed under Settings.',
  props: {
    apiKey: PieceAuth.SecretText({
      displayName: 'Public Write Key',
      required: true,
      description: 'The Public Write Key from Dittofeed Settings. Paste it with or without the "Basic " prefix.',
    }),
    baseUrl: Property.ShortText({
      displayName: 'Base URL',
      required: true,
      description: 'Dittofeed Cloud: https://app.dittofeed.com. Self-hosted: the URL of your instance, for example http://<host>:3000. The default value only fits a local development setup.',
      defaultValue: 'http://localhost:3200',
    }),
    adminApiKey: PieceAuth.SecretText({
      displayName: 'Admin API Key',
      required: false,
      description: 'Optional. Needed only for admin actions (segments, subscription groups, deliveries, events, delete user). Create it under Settings → Admin API Key. When set, Workspace ID is required too.',
    }),
    workspaceId: Property.ShortText({
      displayName: 'Workspace ID',
      required: false,
      description: 'Required when an Admin API Key is set; not needed for the write-key actions. Copy it from Dittofeed → Settings.',
    }),
  },
  required: true,
  validate: async ({ auth }) => validateConnection({ auth }),
});
