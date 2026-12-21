import { randomBytes } from 'crypto';
import { httpClient, HttpError, HttpMethod } from '@activepieces/pieces-common';
import { tryCatch } from '@activepieces/pieces-framework';
import { MatomoAuthType } from './auth';

const DATE_AND_TIME = /^(\d{4}-\d{2}-\d{2})[T ]\d{2}:\d{2}/;
const HAS_ZONE = /(?:Z|[+-]\d{2}:?\d{2})$/i;
const UTC_OFFSET = /^UTC([+-]\d+(?:\.\d+)?)$/;
const MS_PER_HOUR = 3_600_000;
const CONNECTION_CHECK_LOGIN = 'activepieces-connection-check';
const VISITOR_ID = /^[0-9a-f]{16}$/i;
const DIMENSION = /^dimension\d+$/;
const FORM = { 'Content-Type': 'application/x-www-form-urlencoded' };
const DEFAULT_USER_AGENT = 'Activepieces';

export const matomoApi = {
  checkConnection,
  listSites,
  listGoals,
  listReports,
  getReport,
  getVisitorProfile,
  listCustomDimensions,
  addAnnotation,
  annotationDate,
  dateFor,
  apiUrl,
  trackingUrl,
  track,
  orderItems,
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

async function listGoals({ auth, siteId }: { auth: MatomoAuthType; siteId: string }): Promise<MatomoGoal[]> {
  const body = await call({ auth, method: 'Goals.getGoals', params: { idSite: siteId } });
  return rowsOf(body).map((goal) => ({
    id: String(goal['idgoal'] ?? ''),
    name: typeof goal['name'] === 'string' ? goal['name'] : '',
  }));
}

async function listReports({ auth, siteId }: { auth: MatomoAuthType; siteId: string }): Promise<MatomoReport[]> {
  const body = await call({
    auth,
    method: 'API.getReportMetadata',
    params: { idSites: siteId, hideMetricsDoc: '1' },
  });
  return rowsOf(body).map((report) => {
    const parameters = isRecord(report['parameters'])
      ? new URLSearchParams(
          Object.entries(report['parameters']).map(([key, value]): [string, string] => [key, String(value)]),
        ).toString()
      : '';
    const method = `${String(report['module'])}.${String(report['action'])}`;
    return {
      name: `${String(report['category'] ?? '')}: ${String(report['name'] ?? method)}`,
      value: parameters === '' ? method : `${method}?${parameters}`,
    };
  });
}

async function getReport({
  auth,
  siteId,
  report,
  period,
  date,
  segment,
  limit,
}: {
  auth: MatomoAuthType;
  siteId: string;
  report: string;
  period: string;
  date: string;
  segment: string | undefined;
  limit: number | undefined;
}): Promise<unknown> {
  const [method, parameters = ''] = report.trim().split('?');
  return call({
    auth,
    method,
    params: withoutEmpty({
      ...Object.fromEntries(new URLSearchParams(parameters)),
      idSite: siteId,
      period,
      date: date.trim(),
      segment: segment?.trim(),
      filter_limit: limit,
    }),
  });
}

async function track({
  auth,
  siteId,
  params,
  visit,
}: {
  auth: MatomoAuthType;
  siteId: string;
  params: Record<string, string | number | undefined>;
  visit: MatomoVisit;
}): Promise<MatomoTracked> {
  const userId = clean(visit.user_id);
  const customerIp = clean(visit.customer_ip);
  const givenVisitorId = visitorIdOf(visit.visitor_id);
  const isNewVisitor = givenVisitorId === undefined && userId === undefined && customerIp === undefined;
  const visitorId = isNewVisitor ? randomBytes(8).toString('hex') : givenVisitorId;
  const referrer = clean(visit.referrer_url);
  const authenticated = {
    cdt: unixTime(visit.time),
    cip: customerIp,
    country: clean(visit.country)?.toLowerCase(),
    region: clean(visit.region),
    city: clean(visit.city),
  };
  const needsToken = Object.values(authenticated).some((value) => value !== undefined);
  const { error } = await tryCatch(() =>
    httpClient.sendRequest<string>({
      method: HttpMethod.POST,
      url: trackingUrl(auth.domain),
      body: new URLSearchParams(
        withoutEmpty({
          ...dimensionsOf(visit.custom_dimensions),
          url: clean(visit.url),
          ...params,
          ...authenticated,
          idsite: siteId,
          rec: '1',
          apiv: '1',
          send_image: '0',
          _id: visitorId,
          new_visit: isNewVisitor ? '1' : undefined,
          uid: userId,
          ua: clean(visit.user_agent) ?? DEFAULT_USER_AGENT,
          urlref: referrer,
          _ref: referrer,
          _rcn: clean(visit.campaign_name),
          _rck: clean(visit.campaign_keyword),
          token_auth: needsToken ? auth.tokenAuth : undefined,
        }),
      ).toString(),
      headers: FORM,
      responseType: 'text',
      redactBodyInErrors: true,
    }),
  );
  if (error instanceof HttpError) {
    const causes = [
      `site ${siteId} does not exist`,
      ...(params['ec_id'] === undefined ? [] : [`order ${String(params['ec_id'])} is already recorded on this site`]),
      ...(needsToken
        ? ['the token has no write access to the site, which Time, Customer IP, Country, Region and City need']
        : []),
    ];
    throw new Error(
      `Matomo refused the tracking request (HTTP ${error.response.status}) and does not say why. Likely causes: ${causes.join('; ')}.`,
    );
  }
  if (error !== null) {
    throw error;
  }
  return withoutEmpty({ site_id: siteId, visitor_id: visitorId, user_id: userId });
}

async function getVisitorProfile({
  auth,
  siteId,
  userId,
  visitorId,
  visits,
}: {
  auth: MatomoAuthType;
  siteId: string;
  userId: string | undefined;
  visitorId: string | undefined;
  visits: number | undefined;
}): Promise<Record<string, unknown>> {
  const user = clean(userId);
  const visitor = visitorIdOf(visitorId);
  if (user === undefined && visitor === undefined) {
    throw new Error('Give a User ID or a Visitor ID to look up.');
  }
  const body = await call({
    auth,
    method: 'Live.getVisitorProfile',
    params: withoutEmpty({
      idSite: siteId,
      visitorId: visitor,
      segment: visitor === undefined && user !== undefined ? `userId==${encodeURIComponent(user)}` : undefined,
      limitVisits: visits,
    }),
  });
  return isRecord(body) ? { found: true, ...body } : { found: false };
}

async function listCustomDimensions({
  auth,
  siteId,
}: {
  auth: MatomoAuthType;
  siteId: string;
}): Promise<MatomoCustomDimension[]> {
  const body = await call({ auth, method: 'CustomDimensions.getConfiguredCustomDimensions', params: { idSite: siteId } });
  return rowsOf(body)
    .filter((dimension) => dimension['active'] !== false && dimension['active'] !== 0 && dimension['active'] !== '0')
    .map((dimension) => ({
      field: `dimension${String(dimension['idcustomdimension'] ?? '')}`,
      name: String(dimension['name'] ?? ''),
      scope: String(dimension['scope'] ?? ''),
    }));
}

function orderItems(items: unknown[] | undefined): string | undefined {
  if (items === undefined || items.length === 0) {
    return undefined;
  }
  return JSON.stringify(
    items.map((item, index) => {
      if (Array.isArray(item)) {
        return item;
      }
      if (!isRecord(item) || String(item['sku'] ?? '').trim() === '') {
        throw new Error(`Item ${index + 1} has no SKU. Every order item needs one.`);
      }
      return [
        String(item['sku']).trim(),
        String(item['name'] ?? ''),
        String(item['category'] ?? ''),
        Number(item['price'] ?? 0),
        Number(item['quantity'] ?? 1),
      ];
    }),
  );
}

function apiUrl(domain: string): string {
  const address = domain.trim().replace(/\/+$/, '');
  return /\.php$/i.test(address) ? address : `${address}/index.php`;
}

function trackingUrl(domain: string): string {
  return apiUrl(domain).replace(/[^/]+\.php$/i, 'matomo.php');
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
      headers: FORM,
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

function visitorIdOf(given: string | undefined): string | undefined {
  const visitorId = clean(given);
  if (visitorId !== undefined && !VISITOR_ID.test(visitorId)) {
    throw new Error('The Visitor ID must be 16 characters of 0-9 and a-f, as in the _pk_id cookie of Matomo.');
  }
  return visitorId?.toLowerCase();
}

function dimensionsOf(dimensions: Record<string, unknown> | undefined): Record<string, string> {
  return Object.fromEntries(
    Object.entries(dimensions ?? {})
      .filter(([field, value]) => DIMENSION.test(field) && (typeof value === 'string' || typeof value === 'number'))
      .map(([field, value]): [string, string] => [field, String(value).trim()]),
  );
}

function clean(value: string | undefined): string | undefined {
  const text = value?.trim() ?? '';
  return text === '' ? undefined : text;
}

function unixTime(value: string | undefined): string | undefined {
  const given = value?.trim() ?? '';
  if (given === '') {
    return undefined;
  }
  const moment = new Date(given);
  if (Number.isNaN(moment.getTime())) {
    throw new Error(`The time "${given}" is not a date Matomo can use.`);
  }
  return String(Math.floor(moment.getTime() / 1000));
}

function withoutEmpty(fields: Record<string, string | number | undefined>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(fields)
      .map(([key, value]): [string, string] => [key, typeof value === 'number' ? numberText(value) : value ?? ''])
      .filter(([, value]) => value !== ''),
  );
}

function numberText(value: number): string {
  return Number.isFinite(value) ? String(value) : '';
}

function rowsOf(body: unknown): Record<string, unknown>[] {
  const rows = Array.isArray(body) ? body : isRecord(body) ? Object.values(body) : [];
  return rows.filter(isRecord);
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

type MatomoGoal = {
  id: string;
  name: string;
};

type MatomoReport = {
  name: string;
  value: string;
};

type MatomoCustomDimension = {
  field: string;
  name: string;
  scope: string;
};

type MatomoVisit = {
  user_id?: string;
  visitor_id?: string;
  customer_ip?: string;
  user_agent?: string;
  country?: string;
  region?: string;
  city?: string;
  referrer_url?: string;
  campaign_name?: string;
  campaign_keyword?: string;
  url?: string;
  time?: string;
  custom_dimensions?: Record<string, unknown>;
};

type MatomoTracked = Record<string, string>;
