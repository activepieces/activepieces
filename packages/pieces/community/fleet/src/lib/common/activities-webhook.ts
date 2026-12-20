import { HttpMethod } from '@activepieces/pieces-common';
import { FleetApiError, FleetCredentials, fleetClient } from './client';

export const fleetActivitiesWebhook = {
  register,
  unregister,
  buildDestinationUrl,
  isTestUrl,
  belongsToFlow,
};

async function register({ auth, webhookUrl, secret, settleMs = CONFIRM_DELAY_MS }: { auth: FleetCredentials; webhookUrl: string; secret: string; settleMs?: number | undefined }): Promise<RegisterResult> {
  if (isTestUrl(webhookUrl)) {
    return { outcome: 'skipped_test' };
  }
  const config = await readConfig({ auth, timeoutMs: CONFIG_TIMEOUT_MS });
  if (config.outcome === 'forbidden') {
    throw new Error(NOT_ADMIN_MESSAGE);
  }
  const desired = buildDestinationUrl({ webhookUrl, secret });
  const current = config.destinationUrl;
  if (current === desired && config.enabled) {
    return { outcome: 'reused', destinationUrl: desired };
  }
  if (config.gitopsMode) {
    throw new Error(GITOPS_MESSAGE);
  }
  if (current.length > 0 && !belongsToFlow({ url: current, webhookUrl })) {
    throw new Error(describeTakenUrl({ current, enabled: config.enabled, webhookUrl }));
  }
  const written = await writeWebhook({ auth, enabled: true, destinationUrl: desired, timeoutMs: CONFIG_TIMEOUT_MS });
  if (written === 'forbidden') {
    throw new Error(NOT_ADMIN_MESSAGE);
  }
  await new Promise((resolve) => setTimeout(resolve, settleMs));
  const check = await tryCatchRead({ auth });
  if (check !== null && check.outcome === 'ok' && check.destinationUrl !== desired) {
    throw new Error('Another flow or user changed the Fleet activities webhook at the same time. Turn this flow off and on again to retry.');
  }
  return { outcome: 'registered', destinationUrl: desired };
}

async function unregister({ auth, webhookUrl, registeredUrl }: { auth: FleetCredentials; webhookUrl: string; registeredUrl: string | null }): Promise<UnregisterResult> {
  if (isTestUrl(webhookUrl) || registeredUrl === null || registeredUrl.length === 0) {
    return 'nothing_to_remove';
  }
  try {
    const config = await readConfig({ auth });
    if (config.outcome !== 'forbidden' && config.gitopsMode && config.destinationUrl === registeredUrl) {
      return 'kept_by_gitops';
    }
    if (config.outcome === 'forbidden' || config.gitopsMode || config.destinationUrl !== registeredUrl) {
      return 'left_in_place';
    }
    const written = await writeWebhook({ auth, enabled: false, destinationUrl: '' });
    return written === 'forbidden' ? 'left_in_place' : 'removed';
  } catch (error) {
    if (error instanceof FleetApiError && error.status === 404) {
      return 'left_in_place';
    }
    throw error;
  }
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
  if (!URL.canParse(url)) {
    return trimFlowPath(withoutQuery(url).trim());
  }
  const parsed = new URL(url.trim());
  return `${parsed.hostname.toLowerCase()}${trimFlowPath(parsed.pathname)}`;
}

function trimFlowPath(path: string): string {
  return path.replace(/\/+$/, '').replace(/\/(draft(\/sync)?|test|sync)$/, '');
}

function withoutQuery(url: string): string {
  const cut = url.search(/[?#]/);
  return cut === -1 ? url : url.slice(0, cut);
}

function describeTakenUrl({ current, enabled, webhookUrl }: { current: string; enabled: boolean; webhookUrl: string }): string {
  const parsed = URL.canParse(current) ? new URL(current) : null;
  const own = URL.canParse(webhookUrl) ? new URL(webhookUrl) : null;
  const flowId = parsed === null ? '' : (parsed.pathname.split('/webhooks/')[1]?.split('/')[0] ?? '');
  if (parsed !== null && own !== null && parsed.host.toLowerCase() === own.host.toLowerCase() && flowId.length > 0) {
    const how = enabled ? 'already uses' : 'is saved, turned off, as';
    return `Activepieces flow ${flowId} ${how} the Fleet activities webhook, and Fleet allows only one. Clear the URL in Fleet (or turn that flow off if it still uses this trigger), or use the New Activity trigger.`;
  }
  const where = parsed === null ? 'an address that is not a valid URL' : parsed.host;
  const state = enabled ? 'already sends activities to' : 'has a turned-off activities webhook set to';
  return `Fleet ${state} ${where}, and Fleet allows only one URL. Clear it in Fleet, or use the New Activity trigger.`;
}

async function tryCatchRead({ auth }: { auth: FleetCredentials }): Promise<ConfigRead | null> {
  try {
    return await readConfig({ auth, timeoutMs: CONFIG_TIMEOUT_MS });
  } catch {
    return null;
  }
}

async function readConfig({ auth, timeoutMs }: { auth: FleetCredentials; timeoutMs?: number }): Promise<ConfigRead> {
  const response = await tryRequest({ auth, method: HttpMethod.GET, body: undefined, timeoutMs });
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

async function writeWebhook({ auth, enabled, destinationUrl, timeoutMs }: { auth: FleetCredentials; enabled: boolean; destinationUrl: string; timeoutMs?: number }): Promise<'ok' | 'forbidden'> {
  const response = await tryRequest({
    auth,
    timeoutMs,
    method: HttpMethod.PATCH,
    body: { webhook_settings: { activities_webhook: { enable_activities_webhook: enabled, destination_url: destinationUrl } } },
  });
  return response === 'forbidden' ? 'forbidden' : 'ok';
}

async function tryRequest({ auth, method, body, timeoutMs }: { auth: FleetCredentials; method: HttpMethod; body: Record<string, unknown> | undefined; timeoutMs?: number }): Promise<unknown> {
  try {
    const response = await fleetClient.request<unknown>({ auth, method, path: '/config', body, redactBody: true, timeoutMs });
    return response.body;
  } catch (error) {
    if (error instanceof FleetApiError && FORBIDDEN_STATUSES.includes(error.status)) {
      return 'forbidden';
    }
    throw error;
  }
}

const FORBIDDEN_STATUSES = [403];
const CONFIG_TIMEOUT_MS = 5000;
const CONFIRM_DELAY_MS = 2 * CONFIG_TIMEOUT_MS + 1000;
const NOT_ADMIN_MESSAGE = 'New Activity (Instant) sets its webhook in Fleet, which needs an API token from a Fleet global admin. Use an admin token, or the New Activity trigger.';
const GITOPS_MESSAGE = 'Fleet is managed with GitOps, so this flow cannot set its webhook in Fleet. Use the New Activity trigger.';

type ConfigRead = { outcome: 'forbidden' } | { outcome: 'ok'; enabled: boolean; destinationUrl: string; gitopsMode: boolean };

export type RegisterResult =
  | { outcome: 'registered' | 'reused'; destinationUrl: string }
  | { outcome: 'skipped_test' };

export type UnregisterResult = 'removed' | 'kept_by_gitops' | 'left_in_place' | 'nothing_to_remove';
