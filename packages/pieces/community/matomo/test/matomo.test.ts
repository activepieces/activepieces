import { afterEach, describe, expect, test, vi } from 'vitest';
import { addAnnotationAction } from '../src/lib/actions/add-annotation';
import { getReportAction } from '../src/lib/actions/get-report';
import { getVisitorProfileAction } from '../src/lib/actions/get-visitor-profile';
import { trackCartUpdateAction } from '../src/lib/actions/track-cart-update';
import { trackDownloadAction } from '../src/lib/actions/track-download';
import { trackEcommerceOrderAction } from '../src/lib/actions/track-ecommerce-order';
import { trackEventAction } from '../src/lib/actions/track-event';
import { trackGoalConversionAction } from '../src/lib/actions/track-goal-conversion';
import { trackRefundAction } from '../src/lib/actions/track-refund';
import { matomoApi } from '../src/lib/api';
import { matomoAuth } from '../src/lib/auth';

const TOKEN = 'abc123token';
const AUTH = { domain: 'https://matomo.example.com/', tokenAuth: TOKEN, siteId: '3' };
const SITE = { idsite: 3, name: 'Shop', timezone: 'America/Los_Angeles' };

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function matomo(answer: (method: string, query: URLSearchParams) => unknown, status = 200) {
  const seen: { url: URL; contentType: string; body: string }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      seen.push({ url, contentType: new Headers(init?.headers).get('content-type') ?? '', body: String(init?.body ?? '') });
      const body = answer(url.searchParams.get('method') ?? '', url.searchParams);
      const refused = typeof body === 'string' || (typeof body === 'object' && body !== null && 'result' in body);
      return new Response(typeof body === 'string' ? body : JSON.stringify(body), {
        status: refused ? status : 200,
        headers: { 'content-type': typeof body === 'string' ? 'text/html' : 'application/json' },
      });
    }),
  );
  return seen;
}

function run(propsValue: Record<string, unknown>) {
  return addAnnotationAction.run({ auth: { type: 'CUSTOM_AUTH', props: AUTH }, propsValue } as never);
}

function validate(auth: typeof AUTH) {
  return matomoAuth.validate?.({ auth } as never);
}

describe('add annotation', () => {
  test('sends the token in a form body, never in the address', async () => {
    const seen = matomo(() => ({ idNote: 7 }));
    const result = await run({ note: 'Launch', date: '2026-12-07', starred: false });
    expect(result).toEqual({ success: true, data: { idNote: 7 } });
    expect(seen).toHaveLength(1);
    expect(seen[0].url.origin + seen[0].url.pathname).toBe('https://matomo.example.com/index.php');
    expect(seen[0].url.search).not.toContain(TOKEN);
    expect(seen[0].url.searchParams.has('token_auth')).toBe(false);
    expect(seen[0].contentType).toBe('application/x-www-form-urlencoded');
    expect(seen[0].body).toBe(`token_auth=${TOKEN}`);
    expect(Object.fromEntries(seen[0].url.searchParams)).toEqual({
      module: 'API',
      format: 'JSON',
      method: 'Annotations.add',
      idSite: '3',
      note: 'Launch',
      date: '2026-12-07',
      starred: '0',
    });
  });

  test('a picked site wins over the site of the connection, and starred is off unless asked', async () => {
    const seen = matomo(() => ({ idNote: 8 }));
    await run({ note: 'Launch', date: '2026-12-07', site_id: '9' });
    expect(seen[0].url.searchParams.get('idSite')).toBe('9');
    expect(seen[0].url.searchParams.get('starred')).toBe('0');
    await run({ note: 'Launch', date: '2026-12-07', starred: true });
    expect(seen[1].url.searchParams.get('starred')).toBe('1');
  });

  test('an empty date is today in the timezone of the site', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-08T05:00:00Z'), toFake: ['Date'] });
    const seen = matomo((method) => (method === 'SitesManager.getSiteFromId' ? SITE : { idNote: 9 }));
    await run({ note: 'Launch' });
    expect(seen.map((request) => request.url.searchParams.get('method'))).toEqual(['SitesManager.getSiteFromId', 'Annotations.add']);
    expect(seen[1].url.searchParams.get('date')).toBe('2026-12-07');
  });

  test.each([200, 401])('a Matomo error sent with HTTP %i names the method and keeps the reason', async (status) => {
    matomo(() => ({ result: 'error', message: 'The current user is not allowed to add notes for site #3.' }), status);
    await expect(run({ note: 'Launch', date: '2026-12-07' })).rejects.toThrow(
      'Matomo Annotations.add failed: The current user is not allowed to add notes for site #3.',
    );
  });

  test('a failure that is not from Matomo never carries the token', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    matomo(() => 'Bad Gateway', 502);
    const failure = await run({ note: 'Launch', date: '2026-12-07' }).then(
      () => null,
      (error: unknown) => error,
    );
    expect(failure).toBeInstanceOf(Error);
    expect(String(failure)).toContain('502');
    expect(String(failure)).not.toContain(TOKEN);
  });
});

describe('date', () => {
  const now = new Date('2026-12-08T05:00:00Z');
  const pacific = 'America/Los_Angeles';

  test.each([
    ['2026-12-07', pacific, '2026-12-07'],
    [' 2026-12-07 ', pacific, '2026-12-07'],
    ['2026-12-07T23:30:00-08:00', pacific, '2026-12-07'],
    ['2026-12-08T07:30:00.000Z', pacific, '2026-12-07'],
    ['2026-12-08T07:30:00.000Z', 'UTC', '2026-12-08'],
    ['2026-12-08T07:30:00.000Z', 'UTC-8', '2026-12-07'],
    ['2026-12-07T20:00:00Z', 'UTC+5.5', '2026-12-08'],
    ['2026-12-07T23:30:00', pacific, '2026-12-07'],
    ['2026-12-07 23:30:00', 'UTC', '2026-12-07'],
    ['', pacific, '2026-12-07'],
    ['', 'UTC', '2026-12-08'],
    ['', 'Not/AZone', '2026-12-08'],
    ['yesterday', pacific, 'yesterday'],
  ])('%j for a site in %s is %s', (value, timezone, expected) => {
    expect(matomoApi.dateFor({ value, timezone, now })).toBe(expected);
  });
});

describe('address', () => {
  test.each([
    ['https://matomo.example.com', 'https://matomo.example.com/index.php'],
    ['https://matomo.example.com/', 'https://matomo.example.com/index.php'],
    [' https://example.com/matomo// ', 'https://example.com/matomo/index.php'],
    ['https://matomo.example.com/index.php', 'https://matomo.example.com/index.php'],
  ])('%j becomes %s', (domain, expected) => {
    expect(matomoApi.apiUrl(domain)).toBe(expected);
  });
});

describe('connection check', () => {
  test('passes for a token that is a real user and can see the site', async () => {
    const seen = matomo((method) => (method === 'UsersManager.userExists' ? { value: false } : SITE));
    expect(await validate(AUTH)).toEqual({ valid: true });
    expect(seen.map((request) => request.url.searchParams.get('method'))).toEqual(['UsersManager.userExists', 'SitesManager.getSiteFromId']);
    expect(seen[1].url.searchParams.get('idSite')).toBe('3');
    expect(seen.every((request) => request.body === `token_auth=${TOKEN}`)).toBe(true);
  });

  test('fails for a token Matomo treats as anonymous', async () => {
    matomo(() => ({ result: 'error', message: 'You must be logged in to access this functionality.' }), 401);
    const result = await validate(AUTH);
    expect(result).toMatchObject({ valid: false });
    expect(result && 'error' in result ? result.error : '').toContain('Matomo did not accept this token');
  });

  test('fails when the user of the token cannot see the site', async () => {
    matomo(
      (method) =>
        method === 'UsersManager.userExists'
          ? { value: false }
          : { result: 'error', message: "You can't access this resource as it requires 'view' access for the website id = 3." },
      401,
    );
    const result = await validate(AUTH);
    expect(result && 'error' in result ? result.error : '').toContain('This token cannot see site 3');
  });

  test('fails when the site does not exist', async () => {
    matomo((method) => (method === 'UsersManager.userExists' ? { value: false } : []));
    const result = await validate(AUTH);
    expect(result && 'error' in result ? result.error : '').toContain('There is no site with ID 3');
  });

  test('fails when the address does not answer like Matomo', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    matomo(() => 'Not Found', 404);
    const result = await validate(AUTH);
    expect(result && 'error' in result ? result.error : '').toContain('Could not reach the Matomo API at https://matomo.example.com/index.php');
  });
});

function tracker(status = 204) {
  const seen: { url: URL; contentType: string; body: URLSearchParams }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      seen.push({
        url: new URL(input instanceof Request ? input.url : String(input)),
        contentType: new Headers(init?.headers).get('content-type') ?? '',
        body: new URLSearchParams(String(init?.body ?? '')),
      });
      return new Response(status === 204 ? null : 'GIF89a', { status });
    }),
  );
  return seen;
}

function runAction(action: { run: (context: never) => Promise<unknown> }, propsValue: Record<string, unknown>) {
  return action.run({ auth: { type: 'CUSTOM_AUTH', props: AUTH }, propsValue } as never);
}

describe('tracking', () => {
  const order = { order_id: 'A-1001', revenue: 59.5 };

  test('an order goes to matomo.php as a form body, with no token and nothing in the address', async () => {
    const seen = tracker();
    const result = await runAction(trackEcommerceOrderAction, {
      ...order,
      subtotal: 50,
      tax: 4.5,
      shipping: 5,
      items: [{ sku: 'T3-PRO', name: 'Total CMS Pro', category: 'Licence', price: 50, quantity: 1 }, ['RAW', 'Raw row', '', 0, 2]],
    });
    const visitorId = seen[0].body.get('_id');
    expect(visitorId).toMatch(/^[0-9a-f]{16}$/);
    expect(seen).toHaveLength(1);
    expect(seen[0].url.href).toBe('https://matomo.example.com/matomo.php');
    expect(seen[0].contentType).toBe('application/x-www-form-urlencoded');
    expect(Object.fromEntries(seen[0].body)).toEqual({
      idsite: '3',
      rec: '1',
      apiv: '1',
      send_image: '0',
      idgoal: '0',
      ec_id: 'A-1001',
      revenue: '59.5',
      ec_st: '50',
      ec_tx: '4.5',
      ec_sh: '5',
      ec_items: JSON.stringify([
        ['T3-PRO', 'Total CMS Pro', 'Licence', 50, 1],
        ['RAW', 'Raw row', '', 0, 2],
      ]),
      _id: visitorId,
      new_visit: '1',
      ua: 'Activepieces',
    });
    expect(result).toEqual({ site_id: '3', visitor_id: visitorId, order_id: 'A-1001', revenue: 59.5 });
  });

  test('a revenue of zero is still sent', async () => {
    const seen = tracker();
    await runAction(trackEcommerceOrderAction, { order_id: 'FREE-1', revenue: 0 });
    expect(seen[0].body.get('revenue')).toBe('0');
  });

  test('a time is sent as UTC seconds and brings the token, in the body only', async () => {
    const seen = tracker();
    await runAction(trackEcommerceOrderAction, { ...order, time: '2026-12-01T10:00:00.000Z' });
    expect(seen[0].body.get('cdt')).toBe('1796119200');
    expect(seen[0].body.get('token_auth')).toBe(TOKEN);
    expect(seen[0].url.href).not.toContain(TOKEN);
  });

  test('a user id replaces the made-up visitor, a visitor id is kept, the picked site wins', async () => {
    const seen = tracker();
    const byUser = await runAction(trackEcommerceOrderAction, { ...order, user_id: ' pat@example.com ', site_id: '9' });
    await runAction(trackEcommerceOrderAction, { ...order, visitor_id: 'ABCDEF0123456789', url: 'https://shop.example.com/thanks' });
    expect(seen[0].body.get('uid')).toBe('pat@example.com');
    expect(seen[0].body.has('_id')).toBe(false);
    expect(seen[0].body.has('new_visit')).toBe(false);
    expect(seen[1].body.has('new_visit')).toBe(false);
    expect(seen[0].body.get('idsite')).toBe('9');
    expect(byUser).toEqual({ site_id: '9', user_id: 'pat@example.com', order_id: 'A-1001', revenue: 59.5 });
    expect(seen[1].body.get('_id')).toBe('abcdef0123456789');
    expect(seen[1].body.get('url')).toBe('https://shop.example.com/thanks');
  });

  test.each([
    ['a visitor id that is not 16 hex characters', { ...order, visitor_id: 'not-a-visitor' }, /Visitor ID must be 16 characters/],
    ['an item with no SKU', { ...order, items: [{ name: 'No code' }] }, /Item 1 has no SKU/],
    ['a time that is not a date', { ...order, time: 'soon' }, /is not a date Matomo can use/],
  ])('%s stops before anything is sent', async (_name, propsValue, message) => {
    const seen = tracker();
    await expect(runAction(trackEcommerceOrderAction, propsValue)).rejects.toThrow(message);
    expect(seen).toHaveLength(0);
  });

  test('a refusal names the status and never carries the token', async () => {
    tracker(400);
    const failure = await runAction(trackEcommerceOrderAction, { ...order, time: '2020-01-01T00:00:00.000Z' }).catch(
      (e: unknown) => e,
    );
    expect(String(failure)).toContain('Matomo refused the tracking request (HTTP 400)');
    expect(String(failure)).toContain('order A-1001 is already recorded on this site');
    expect(String(failure)).toContain('the token has no write access to the site');
    expect(String(failure)).not.toContain(TOKEN);
    expect(JSON.stringify(failure)).not.toContain(TOKEN);
  });

  test('an event sends its fields and a new random visitor each time', async () => {
    const seen = tracker();
    const result = await runAction(trackEventAction, { category: 'Licence', action: 'Purchased', name: 'Pro', value: 199 });
    await runAction(trackEventAction, { category: 'Trial', action: 'Started' });
    expect(Object.fromEntries(seen[0].body)).toMatchObject({ idsite: '3', e_c: 'Licence', e_a: 'Purchased', e_n: 'Pro', e_v: '199' });
    expect(seen[0].body.get('_id')).toMatch(/^[0-9a-f]{16}$/);
    expect(seen[1].body.get('_id')).not.toBe(seen[0].body.get('_id'));
    expect(seen[1].body.has('e_n')).toBe(false);
    expect(seen[1].body.has('e_v')).toBe(false);
    expect(result).toEqual({ site_id: '3', visitor_id: seen[0].body.get('_id'), category: 'Licence', action: 'Purchased' });
  });

  test('a goal conversion sends the goal and its revenue', async () => {
    const seen = tracker();
    const result = await runAction(trackGoalConversionAction, { goal: '4', revenue: 20, user_id: 'pat@example.com' });
    expect(Object.fromEntries(seen[0].body)).toMatchObject({ idsite: '3', idgoal: '4', revenue: '20', uid: 'pat@example.com' });
    expect(result).toEqual({ site_id: '3', user_id: 'pat@example.com', goal_id: '4' });
  });

  test('who, where from and where: every field reaches Matomo, and location fields bring the token', async () => {
    const seen = tracker();
    const result = await runAction(trackEcommerceOrderAction, {
      ...order,
      customer_ip: ' 203.0.113.9 ',
      user_agent: 'Mozilla/5.0 (Macintosh)',
      country: 'US',
      region: 'CA',
      city: 'San Diego',
      referrer_url: 'https://www.google.com/',
      campaign_name: 'black-friday',
      campaign_keyword: 'cms',
      custom_dimensions: { dimension2: 'Pro', dimension5: 3, dimension9: '', note: 'not a dimension' },
    });
    expect(Object.fromEntries(seen[0].body)).toMatchObject({
      cip: '203.0.113.9',
      ua: 'Mozilla/5.0 (Macintosh)',
      country: 'us',
      region: 'CA',
      city: 'San Diego',
      urlref: 'https://www.google.com/',
      _ref: 'https://www.google.com/',
      _rcn: 'black-friday',
      _rck: 'cms',
      dimension2: 'Pro',
      dimension5: '3',
      token_auth: TOKEN,
    });
    expect(seen[0].body.has('dimension9')).toBe(false);
    expect(seen[0].body.has('note')).toBe(false);
    expect(seen[0].body.has('_id')).toBe(false);
    expect(seen[0].body.has('new_visit')).toBe(false);
    expect(result).toEqual({ site_id: '3', order_id: 'A-1001', revenue: 59.5 });
  });

  test('a referrer, campaign and user agent need no token', async () => {
    const seen = tracker();
    await runAction(trackGoalConversionAction, { goal: '4', referrer_url: 'https://example.org/', campaign_name: 'spring', user_agent: 'curl' });
    expect(seen[0].body.has('token_auth')).toBe(false);
    expect(seen[0].body.get('_rcn')).toBe('spring');
  });

  test('a request without a User Agent still names one, because Matomo drops the default of Node', async () => {
    const seen = tracker();
    await runAction(trackEventAction, { category: 'Checkout', action: 'Started' });
    await runAction(trackEventAction, { category: 'Checkout', action: 'Started', user_agent: '  ' });
    await runAction(trackEventAction, { category: 'Checkout', action: 'Started', user_agent: 'Mozilla/5.0 (Macintosh)' });
    expect(seen.map((request) => request.body.get('ua'))).toEqual(['Activepieces', 'Activepieces', 'Mozilla/5.0 (Macintosh)']);
  });

  test('a cart update is an order with no order id', async () => {
    const seen = tracker();
    const result = await runAction(trackCartUpdateAction, { revenue: 99, items: [{ sku: 'T3-PRO', price: 99 }], visitor_id: 'abcdef0123456789' });
    expect(Object.fromEntries(seen[0].body)).toEqual({
      idsite: '3',
      rec: '1',
      apiv: '1',
      send_image: '0',
      idgoal: '0',
      revenue: '99',
      ec_items: JSON.stringify([['T3-PRO', '', '', 99, 1]]),
      _id: 'abcdef0123456789',
      ua: 'Activepieces',
    });
    expect(result).toEqual({ site_id: '3', visitor_id: 'abcdef0123456789', cart_total: 99 });
  });

  test('a refund is a second order with a negative total and its own id', async () => {
    const seen = tracker();
    const first = await runAction(trackRefundAction, { order_id: ' A-1001 ', amount: 25, user_id: 'pat@example.com' });
    await runAction(trackRefundAction, { order_id: 'A-1001', amount: -10.5, refund_id: 'A-1001-refund-2', user_id: 'pat@example.com' });
    expect(Object.fromEntries(seen[0].body)).toMatchObject({ idgoal: '0', ec_id: 'A-1001-refund', revenue: '-25', uid: 'pat@example.com' });
    expect(Object.fromEntries(seen[1].body)).toMatchObject({ ec_id: 'A-1001-refund-2', revenue: '-10.5' });
    expect(first).toEqual({ site_id: '3', user_id: 'pat@example.com', order_id: 'A-1001', refund_id: 'A-1001-refund', revenue: -25 });
  });

  test('a refund of nothing is stopped', async () => {
    const seen = tracker();
    await expect(runAction(trackRefundAction, { order_id: 'A-1001', amount: 0 })).rejects.toThrow(/Amount must be a number other than 0/);
    expect(seen).toHaveLength(0);
  });

  test('a download sends the file as both the download and the page', async () => {
    const seen = tracker();
    const result = await runAction(trackDownloadAction, { file_url: ' https://example.com/files/app-3.7.0.zip ', user_id: 'pat@example.com' });
    expect(Object.fromEntries(seen[0].body)).toMatchObject({
      download: 'https://example.com/files/app-3.7.0.zip',
      url: 'https://example.com/files/app-3.7.0.zip',
      uid: 'pat@example.com',
    });
    expect(result).toEqual({ site_id: '3', user_id: 'pat@example.com', file_url: 'https://example.com/files/app-3.7.0.zip' });
  });

  test.each([
    ['https://matomo.example.com', 'https://matomo.example.com/matomo.php'],
    ['https://example.com/analytics/', 'https://example.com/analytics/matomo.php'],
    ['https://matomo.example.com/index.php', 'https://matomo.example.com/matomo.php'],
  ])('tracking address of %s is %s', (domain, expected) => {
    expect(matomoApi.trackingUrl(domain)).toBe(expected);
  });
});

describe('reports', () => {
  test('a report is read with its site, period, date, segment and row limit', async () => {
    const seen = matomo(() => ({ nb_visits: 12 }));
    const result = await runAction(getReportAction, {
      report: 'VisitsSummary.get',
      period: 'day',
      date: ' yesterday ',
      segment: 'countryCode==us',
      limit: 5,
    });
    expect(result).toEqual({ nb_visits: 12 });
    expect(Object.fromEntries(seen[0].url.searchParams)).toEqual({
      module: 'API',
      format: 'JSON',
      method: 'VisitsSummary.get',
      idSite: '3',
      period: 'day',
      date: 'yesterday',
      segment: 'countryCode==us',
      filter_limit: '5',
    });
    expect(seen[0].body).toBe(`token_auth=${TOKEN}`);
  });

  test('a report with its own parameters keeps them, and the picked site wins', async () => {
    const seen = matomo(() => []);
    await runAction(getReportAction, { report: 'Goals.get?idGoal=2', period: 'range', date: '2026-12-01,2026-12-07', site_id: '9' });
    expect(Object.fromEntries(seen[0].url.searchParams)).toEqual({
      module: 'API',
      format: 'JSON',
      method: 'Goals.get',
      idGoal: '2',
      idSite: '9',
      period: 'range',
      date: '2026-12-01,2026-12-07',
    });
  });

  test('a Matomo error names the report method', async () => {
    matomo(() => ({ result: 'error', message: "The method 'nope' does not exist" }), 400);
    await expect(runAction(getReportAction, { report: 'Nope.nope', period: 'day', date: 'today' })).rejects.toThrow(
      "Matomo Nope.nope failed: The method 'nope' does not exist",
    );
  });

  test('reports and goals are listed for the dropdowns', async () => {
    matomo((method) =>
      method === 'Goals.getGoals'
        ? { '1': { idgoal: '1', name: 'Trial' }, '2': { idgoal: '2', name: 'Purchase' } }
        : [
            { category: 'Visitors', name: 'Visits Summary', module: 'VisitsSummary', action: 'get' },
            { category: 'Goals', name: 'Goal Purchase', module: 'Goals', action: 'get', parameters: { idGoal: 2 } },
          ],
    );
    expect(await matomoApi.listGoals({ auth: AUTH, siteId: '3' })).toEqual([
      { id: '1', name: 'Trial' },
      { id: '2', name: 'Purchase' },
    ]);
    expect(await matomoApi.listReports({ auth: AUTH, siteId: '3' })).toEqual([
      { name: 'Visitors: Visits Summary', value: 'VisitsSummary.get' },
      { name: 'Goals: Goal Purchase', value: 'Goals.get?idGoal=2' },
    ]);
  });
});

describe('visitor profile', () => {
  test('a user id is looked up as a segment, with its value encoded', async () => {
    const seen = matomo(() => ({ totalVisits: 4, totalEcommerceRevenue: 199 }));
    const result = await runAction(getVisitorProfileAction, { user_id: ' pat+shop@example.com ', visits: 3 });
    expect(result).toEqual({ found: true, totalVisits: 4, totalEcommerceRevenue: 199 });
    expect(Object.fromEntries(seen[0].url.searchParams)).toEqual({
      module: 'API',
      format: 'JSON',
      method: 'Live.getVisitorProfile',
      idSite: '3',
      segment: 'userId==pat%2Bshop%40example.com',
      limitVisits: '3',
    });
  });

  test('a visitor id wins over the user id, and no visits is found: false', async () => {
    const seen = matomo(() => []);
    const result = await runAction(getVisitorProfileAction, { user_id: 'pat@example.com', visitor_id: 'ABCDEF0123456789', site_id: '9' });
    expect(result).toEqual({ found: false });
    expect(seen[0].url.searchParams.get('visitorId')).toBe('abcdef0123456789');
    expect(seen[0].url.searchParams.has('segment')).toBe(false);
    expect(seen[0].url.searchParams.get('idSite')).toBe('9');
  });

  test('nobody to look up is stopped before a request', async () => {
    const seen = matomo(() => []);
    await expect(runAction(getVisitorProfileAction, {})).rejects.toThrow('Give a User ID or a Visitor ID to look up.');
    expect(seen).toHaveLength(0);
  });

  test('only active custom dimensions are offered', async () => {
    matomo(() => [
      { idcustomdimension: '2', name: 'Edition', scope: 'visit', active: true },
      { idcustomdimension: '3', name: 'Old', scope: 'action', active: false },
    ]);
    expect(await matomoApi.listCustomDimensions({ auth: AUTH, siteId: '3' })).toEqual([
      { field: 'dimension2', name: 'Edition', scope: 'visit' },
    ]);
  });
});
