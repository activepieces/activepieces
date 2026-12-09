import { httpClient, HttpError, HttpMethod } from '@activepieces/pieces-common';
import { tryCatch } from '@activepieces/pieces-framework';
import { MatomoAuthType } from './auth';

const DATE_AND_TIME = /^(\d{4}-\d{2}-\d{2})[T ]\d{2}:\d{2}/;
const HAS_ZONE = /(?:Z|[+-]\d{2}:?\d{2})$/i;
const UTC_OFFSET = /^UTC([+-]\d+(?:\.\d+)?)$/;
const MS_PER_HOUR = 3_600_000;
const CONNECTION_CHECK_LOGIN = 'activepieces-connection-check';

export const matomoApi = {
  checkConnection,
  listSites,
  addAnnotation,
  annotationDate,
  dateFor,
  apiUrl,
};

async function checkConnection({ auth }: { auth: MatomoAuthType }): Promise<void> {
  const { data: answer, error: tokenError } = await tryCatch(() =>
    call({ auth, method: 'UsersManager.userExists', params: { userLogin: CONNECTION_CHECK_LOGIN } }),
  );
  if (tokenError instanceof MatomoApiError) {
    throw new Error(
      `Matomo did not accept this token. Check the Token Auth value and that the token has not expired. Matomo said: ${tokenError.reason}`,
    );
  }
  if (tokenError !== null || !isRecord(answer) || !('value' in answer)) {
    throw new Error(
      `Could not reach the Matomo API at ${apiUrl(auth.domain)}. Check the Matomo Domain: it is the address you open Matomo at.`,
    );
  }
  const { error: siteError } = await tryCatch(() => getSite({ auth, siteId: auth.siteId }));
  if (siteError instanceof MatomoApiError) {
    throw new Error(
      `This token cannot see site ${auth.siteId}. Check the Site ID, and that the user of the token has at least view access to that site. Matomo said: ${siteError.reason}`,
    );
  }
  if (siteError !== null) {
    throw siteError;
  }
}

async function listSites({ auth }: { auth: MatomoAuthType }): Promise<MatomoSite[]> {
  const body = await call({ auth, method: 'SitesManager.getSitesWithAtLeastViewAccess' });
  return Array.isArray(body) ? body.filter(isRecord).map(siteOf) : [];
}

async function addAnnotation({
  auth,
  siteId,
  note,
  date,
  starred,
}: {
  auth: MatomoAuthType;
  siteId: string;
  note: string;
  date: string;
  starred: boolean;
}): Promise<unknown> {
  return call({
    auth,
    method: 'Annotations.add',
    params: { idSite: siteId, note, date, starred: starred ? '1' : '0' },
  });
}

async function annotationDate({
  auth,
  siteId,
  value,
}: {
  auth: MatomoAuthType;
  siteId: string;
  value: string | undefined;
}): Promise<string> {
  const given = (value ?? '').trim();
  const timezone = needsTimezone(given) ? (await getSite({ auth, siteId })).timezone : 'UTC';
  return dateFor({ value: given, timezone, now: new Date() });
}

function dateFor({ value, timezone, now }: { value: string; timezone: string; now: Date }): string {
  const given = value.trim();
  if (given === '') {
    return dayInZone({ moment: now, timezone });
  }
  const dateAndTime = DATE_AND_TIME.exec(given);
  if (dateAndTime === null) {
    return given;
  }
  const moment = new Date(given.replace(' ', 'T'));
  if (!HAS_ZONE.test(given) || Number.isNaN(moment.getTime())) {
    return dateAndTime[1];
  }
  return dayInZone({ moment, timezone });
}

function apiUrl(domain: string): string {
  const address = domain.trim().replace(/\/+$/, '');
  return /\.php$/i.test(address) ? address : `${address}/index.php`;
}

async function call({
  auth,
  method,
  params = {},
}: {
  auth: MatomoAuthType;
  method: string;
  params?: Record<string, string>;
}): Promise<unknown> {
  const { data: response, error } = await tryCatch(() =>
    httpClient.sendRequest<unknown>({
      method: HttpMethod.POST,
      url: apiUrl(auth.domain),
      queryParams: { ...params, module: 'API', format: 'JSON', method },
      body: new URLSearchParams({ token_auth: auth.tokenAuth }).toString(),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      redactBodyInErrors: true,
    }),
  );
  if (error !== null && !(error instanceof HttpError)) {
    throw error;
  }
  const body = error === null ? response.body : error.response.body;
  if (isRecord(body) && body['result'] === 'error') {
    throw new MatomoApiError({ method, reason: String(body['message'] ?? 'no reason given') });
  }
  if (error !== null) {
    throw error;
  }
  return body;
}

async function getSite({ auth, siteId }: { auth: MatomoAuthType; siteId: string }): Promise<MatomoSite> {
  const body = await call({ auth, method: 'SitesManager.getSiteFromId', params: { idSite: siteId } });
  if (!isRecord(body) || body['idsite'] === undefined) {
    throw new MatomoApiError({ method: 'SitesManager.getSiteFromId', reason: `There is no site with ID ${siteId}.` });
  }
  return siteOf(body);
}

function siteOf(site: Record<string, unknown>): MatomoSite {
  return {
    id: String(site['idsite'] ?? ''),
    name: typeof site['name'] === 'string' ? site['name'] : '',
    timezone: typeof site['timezone'] === 'string' ? site['timezone'] : 'UTC',
  };
}

function needsTimezone(given: string): boolean {
  return given === '' || (DATE_AND_TIME.test(given) && HAS_ZONE.test(given));
}

function dayInZone({ moment, timezone }: { moment: Date; timezone: string }): string {
  const offset = UTC_OFFSET.exec(timezone);
  if (offset !== null) {
    return new Date(moment.getTime() + Number(offset[1]) * MS_PER_HOUR).toISOString().slice(0, 10);
  }
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(moment);
    const part = (type: string) => parts.find((item) => item.type === type)?.value ?? '';
    return `${part('year')}-${part('month')}-${part('day')}`;
  } catch {
    return moment.toISOString().slice(0, 10);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

class MatomoApiError extends Error {
  readonly reason: string;

  constructor({ method, reason }: { method: string; reason: string }) {
    super(`Matomo ${method} failed: ${reason}`);
    this.name = 'MatomoApiError';
    this.reason = reason;
  }
}

type MatomoSite = {
  id: string;
  name: string;
  timezone: string;
};
