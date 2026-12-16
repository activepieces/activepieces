import { HttpMethod } from '@activepieces/pieces-common';
import { FleetApiError, FleetCredentials, fleetClient } from './client';

export const fleetActivitiesWebhook = {
  register,
  unregister,
  buildDestinationUrl,
  isTestUrl,
  belongsToFlow,
};

async function register({ auth, webhookUrl, secret }: { auth: FleetCredentials; webhookUrl: string; secret: string }): Promise<RegisterResult> {
  if (isTestUrl(webhookUrl)) {
    return { outcome: 'skipped_test' };
  }
  const config = await readConfig({ auth });
  if (config.outcome === 'forbidden') {
    return { outcome: 'manual_no_permission' };
  }
  if (config.gitopsMode) {
    return { outcome: 'manual_gitops' };
  }
  const desired = buildDestinationUrl({ webhookUrl, secret });
  const current = config.destinationUrl;
  if (current.length > 0 && !belongsToFlow({ url: current, webhookUrl })) {
    throw new Error(
      `Fleet already sends its activities webhook to another address (${describeHost(current)}). Fleet keeps one activities webhook URL per server, so this flow will not replace it. Remove that URL in Fleet (Dashboard, Activity card, Manage automations) if it is no longer used, or use the New Activity trigger instead.`,
    );
  }
  if (current === desired && config.enabled) {
    return { outcome: 'reused', destinationUrl: desired };
  }
  const written = await writeWebhook({ auth, enabled: true, destinationUrl: desired });
  if (written === 'forbidden') {
    return { outcome: 'manual_no_permission' };
  }
  const check = await readConfig({ auth });
  if (check.outcome === 'ok' && check.destinationUrl !== desired) {
    throw new Error('Another flow or user changed the Fleet activities webhook at the same time. Turn this flow off and on again to retry.');
  }
  return { outcome: 'registered', destinationUrl: desired };
}

async function unregister({ auth, webhookUrl, registeredUrl }: { auth: FleetCredentials; webhookUrl: string; registeredUrl: string | null }): Promise<UnregisterResult> {
  if (isTestUrl(webhookUrl) || registeredUrl === null || registeredUrl.length === 0) {
    return 'nothing_to_remove';
  }
  const config = await readConfig({ auth });
  if (config.outcome === 'forbidden' || config.gitopsMode) {
    return 'left_in_place';
  }
  if (config.destinationUrl !== registeredUrl) {
    return 'left_in_place';
  }
  const written = await writeWebhook({ auth, enabled: false, destinationUrl: '' });
  return written === 'forbidden' ? 'left_in_place' : 'removed';
}

function buildDestinationUrl({ webhookUrl, secret }: { webhookUrl: string; secret: string }): string {
  if (secret.length === 0) {
    return webhookUrl;
  }
  const url = new URL(webhookUrl);
  url.searchParams.set('secret', secret);
  return url.toString();
}

function isTestUrl(webhookUrl: string): boolean {
  return withoutQuery(webhookUrl).replace(/\/+$/, '').endsWith('/test');
}

function belongsToFlow({ url, webhookUrl }: { url: string; webhookUrl: string }): boolean {
  const base = flowBase(webhookUrl);
  const candidate = flowBase(url);
  return base.length > 0 && candidate === base;
}

function flowBase(url: string): string {
  return withoutQuery(url).replace(/\/+$/, '').replace(/\/(test|sync)$/, '').toLowerCase();
}

function withoutQuery(url: string): string {
  const cut = url.search(/[?#]/);
  return cut === -1 ? url : url.slice(0, cut);
}

function describeHost(url: string): string {
  const parsed = URL.canParse(url) ? new URL(url) : null;
  return parsed === null ? 'an address that is not a valid URL' : parsed.host;
}

async function readConfig({ auth }: { auth: FleetCredentials }): Promise<ConfigRead> {
  const response = await tryRequest({ auth, method: HttpMethod.GET, body: undefined });
  if (response === 'forbidden') {
    return { outcome: 'forbidden' };
  }
  const body = fleetClient.isRecord(response) ? response : {};
  const webhookSettings = fleetClient.isRecord(body['webhook_settings']) ? body['webhook_settings'] : {};
  const activities = fleetClient.isRecord(webhookSettings['activities_webhook']) ? webhookSettings['activities_webhook'] : {};
  const gitops = fleetClient.isRecord(body['gitops']) ? body['gitops'] : {};
  return {
    outcome: 'ok',
    enabled: fleetClient.readBoolean(activities['enable_activities_webhook']) ?? false,
    destinationUrl: (fleetClient.readString(activities['destination_url']) ?? '').trim(),
    gitopsMode: fleetClient.readBoolean(gitops['gitops_mode_enabled']) ?? false,
  };
}

async function writeWebhook({ auth, enabled, destinationUrl }: { auth: FleetCredentials; enabled: boolean; destinationUrl: string }): Promise<'ok' | 'forbidden'> {
  const response = await tryRequest({
    auth,
    method: HttpMethod.PATCH,
    body: { webhook_settings: { activities_webhook: { enable_activities_webhook: enabled, destination_url: destinationUrl } } },
  });
  return response === 'forbidden' ? 'forbidden' : 'ok';
}

async function tryRequest({ auth, method, body }: { auth: FleetCredentials; method: HttpMethod; body: Record<string, unknown> | undefined }): Promise<unknown> {
  try {
    const response = await fleetClient.request<unknown>({ auth, method, path: '/config', body, redactBody: true });
    return response.body;
  } catch (error) {
    if (error instanceof FleetApiError && FORBIDDEN_STATUSES.includes(error.status)) {
      return 'forbidden';
    }
    throw error;
  }
}

const FORBIDDEN_STATUSES = [403];

type ConfigRead = { outcome: 'forbidden' } | { outcome: 'ok'; enabled: boolean; destinationUrl: string; gitopsMode: boolean };

export type RegisterResult =
  | { outcome: 'registered' | 'reused'; destinationUrl: string }
  | { outcome: 'skipped_test' | 'manual_no_permission' | 'manual_gitops' };

export type UnregisterResult = 'removed' | 'left_in_place' | 'nothing_to_remove';
