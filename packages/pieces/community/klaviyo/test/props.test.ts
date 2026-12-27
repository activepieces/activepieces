import { AppConnectionType } from '@activepieces/pieces-framework';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { klaviyoTransport } from '../src/lib/common/client';
import { allProfileIdsMultiSelectDropdown, listIdDropdown, metricOptions, normalizePhone, profileIdDropdown, profileIdsMultiSelectDropdown } from '../src/lib/common/props';
import { klaviyoInputs } from '../src/lib/common/ai-props';

function stub({ replies }: { replies: Reply[] }): URL[] {
  const seen: URL[] = [];
  vi.spyOn(klaviyoTransport, 'getDispatcher').mockResolvedValue({});
  vi.stubGlobal('fetch', async (input: string | URL) => {
    seen.push(new URL(String(input)));
    const reply = replies[Math.min(seen.length - 1, replies.length - 1)];
    return new Response(JSON.stringify(reply.body), { status: reply.status });
  });
  return seen;
}

function listPage({ ids, next }: { ids: string[]; next: string | null }): Reply {
  return { status: 200, body: { data: ids.map((id) => ({ type: 'list', id, attributes: { name: `List ${id}` } })), links: { next } } };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('klaviyo dropdowns', () => {
  test('lists page through links.next so list 11 is selectable', async () => {
    const first = Array.from({ length: 10 }, (_, index) => `L${index + 1}`);
    const seen = stub({ replies: [listPage({ ids: first, next: 'https://a.klaviyo.com/api/lists?page%5Bcursor%5D=p2' }), listPage({ ids: ['L11'], next: null })] });
    const state = await listIdDropdown.options({ auth: AUTH }, { searchValue: undefined, server: SERVER, project: PROJECT, flows: FLOWS, step: STEP });
    expect(state.options.map((option) => option.value)).toContain('L11');
    expect(seen[1].searchParams.get('page[cursor]')).toBe('p2');
  });

  test('list search uses an exact escaped name filter', async () => {
    const seen = stub({ replies: [listPage({ ids: ['L1'], next: null })] });
    await listIdDropdown.options({ auth: AUTH }, { searchValue: 'My "VIP"', server: SERVER, project: PROJECT, flows: FLOWS, step: STEP });
    expect(seen[0].searchParams.get('filter')).toBe('equals(name,"My \\"VIP\\"")');
  });

  test('profile search with @ filters by exact email; + by phone', async () => {
    const seen = stub({ replies: [{ status: 200, body: { data: [], links: { next: null } } }] });
    await profileIdDropdown.options({ auth: AUTH }, { searchValue: 'a@b.com', server: SERVER, project: PROJECT, flows: FLOWS, step: STEP });
    await profileIdDropdown.options({ auth: AUTH }, { searchValue: '+1 (500) 555-0006', server: SERVER, project: PROJECT, flows: FLOWS, step: STEP });
    await profileIdDropdown.options({ auth: AUTH }, { searchValue: undefined, server: SERVER, project: PROJECT, flows: FLOWS, step: STEP });
    expect(seen[0].searchParams.get('filter')).toBe('equals(email,"a@b.com")');
    expect(seen[1].searchParams.get('filter')).toBe('equals(phone_number,"+15005550006")');
    expect(seen[2].searchParams.get('sort')).toBe('-created');
    expect(seen[2].searchParams.get('page[size]')).toBe('100');
  });

  test('profile multi-selects do not search, so picks made earlier stay selected', async () => {
    const seen = stub({ replies: [{ status: 200, body: { data: [], links: { next: null } } }] });
    await profileIdsMultiSelectDropdown.options({ auth: AUTH, list_id: 'L/1' }, { searchValue: 'a@b.com', server: SERVER, project: PROJECT, flows: FLOWS, step: STEP });
    await allProfileIdsMultiSelectDropdown.options({ auth: AUTH }, { searchValue: 'a@b.com', server: SERVER, project: PROJECT, flows: FLOWS, step: STEP });
    expect(profileIdsMultiSelectDropdown.refreshOnSearch).toBeFalsy();
    expect(allProfileIdsMultiSelectDropdown.refreshOnSearch).toBeFalsy();
    expect(seen[0].pathname).toBe('/api/lists/L%2F1/profiles');
    expect(seen[0].searchParams.get('filter')).toBeNull();
    expect(seen[0].searchParams.get('sort')).toBe('-joined_group_at');
    expect(seen[1].searchParams.get('filter')).toBeNull();
    expect(seen[1].searchParams.get('sort')).toBe('-created');
  });

  test('an error disables the dropdown with the vendor reason', async () => {
    stub({ replies: [{ status: 403, body: { errors: [{ detail: 'Missing scope lists:read' }] } }] });
    const state = await listIdDropdown.options({ auth: AUTH }, { searchValue: undefined, server: SERVER, project: PROJECT, flows: FLOWS, step: STEP });
    expect(state.disabled).toBe(true);
    expect(state.placeholder).toContain('Missing scope lists:read');
  });

  test('qa: more than 500 lists (50 pages) leaves a searchable empty dropdown that says to type the exact name', async () => {
    const ids = Array.from({ length: 10 }, (_, index) => `L${index}`);
    const seen = stub({ replies: [listPage({ ids, next: 'https://a.klaviyo.com/api/lists?page%5Bcursor%5D=more' })] });
    const state = await listIdDropdown.options({ auth: AUTH }, { searchValue: undefined, server: SERVER, project: PROJECT, flows: FLOWS, step: STEP });
    expect(seen).toHaveLength(50);
    expect(state.disabled).toBe(false);
    expect(state.options).toEqual([]);
    expect(state.placeholder).toContain('More than 500 lists');
  });

  test('a list dropdown that runs out of time stops paging and says to type the exact name', async () => {
    const ids = Array.from({ length: 10 }, (_, index) => `L${index}`);
    const seen = stub({ replies: [listPage({ ids, next: 'https://a.klaviyo.com/api/lists?page%5Bcursor%5D=more' })] });
    const realNow = Date.now();
    vi.spyOn(Date, 'now').mockReturnValueOnce(realNow).mockReturnValue(realNow + 41_000);
    const state = await listIdDropdown.options({ auth: AUTH }, { searchValue: undefined, server: SERVER, project: PROJECT, flows: FLOWS, step: STEP });
    expect(seen).toHaveLength(1);
    expect(state.options).toEqual([]);
    expect(state.placeholder).toContain('More than 10 lists');
  });

  test('the metric dropdown on an OAuth connection is disabled with the Private API Key message and calls nothing', async () => {
    const seen = stub({ replies: [{ status: 200, body: { data: [] } }] });
    const state = await metricOptions({ auth: { type: AppConnectionType.OAUTH2, access_token: 'tok', data: {}, props: {} } });
    expect(state).toEqual({ disabled: true, placeholder: "This needs a Klaviyo Private API Key connection (OAuth connections don't have the metrics:read permission).", options: [] });
    expect(seen).toHaveLength(0);
  });

  test('a metric dropdown that runs out of time returns what it found and says the search was partial', async () => {
    const seen = stub({ replies: [{ status: 200, body: { data: [{ type: 'metric', id: 'M1', attributes: { name: 'Placed Order' } }], links: { next: 'https://a.klaviyo.com/api/metrics?page%5Bcursor%5D=c2' } } }] });
    const realNow = Date.now();
    vi.spyOn(Date, 'now').mockReturnValueOnce(realNow).mockReturnValueOnce(realNow).mockReturnValue(realNow + 41_000);
    const state = await metricOptions({ auth: AUTH });
    expect(seen).toHaveLength(1);
    expect(state.options).toEqual([{ label: 'Placed Order', value: 'M1' }]);
    expect(state.placeholder).toContain('Searched part of your metrics');
  });

  test('exactly 1000 metrics lists them all with no more-exist placeholder', async () => {
    const page = ({ offset, last }: { offset: number; last: boolean }): Reply => ({ status: 200, body: { data: Array.from({ length: 200 }, (_, index) => ({ type: 'metric', id: `M${offset + index}`, attributes: { name: `Metric ${offset + index}` } })), links: { next: last ? null : `https://a.klaviyo.com/api/metrics?page%5Bcursor%5D=c${offset + 200}` } } });
    stub({ replies: Array.from({ length: 5 }, (_, index) => page({ offset: index * 200, last: index === 4 })) });
    const all = await metricOptions({ auth: AUTH });
    expect(all.options).toHaveLength(1000);
    expect(all.placeholder).toBeUndefined();
  });

  test('more than 1000 metrics still lists the first 1000 and search filters by name', async () => {
    const page = (offset: number): Reply => ({ status: 200, body: { data: Array.from({ length: 200 }, (_, index) => ({ type: 'metric', id: `M${offset + index}`, attributes: { name: offset + index === 1234 ? 'Placed Order' : `Metric ${offset + index}` } })), links: { next: `https://a.klaviyo.com/api/metrics?page%5Bcursor%5D=c${offset + 200}` } } });
    stub({ replies: Array.from({ length: 25 }, (_, index) => page(index * 200)) });
    const all = await metricOptions({ auth: AUTH });
    expect(all.disabled).toBe(false);
    expect(all.options).toHaveLength(1000);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    stub({ replies: Array.from({ length: 25 }, (_, index) => page(index * 200)) });
    const found = await metricOptions({ auth: AUTH, searchValue: 'placed' });
    expect(found.options).toEqual([{ label: 'Placed Order', value: 'M1234' }]);
  });

  test('input helpers trim blanks and reject impossible dates', () => {
    expect(klaviyoInputs.pageSize({ value: ' ', max: 10, defaultValue: 10 })).toBe(10);
    expect(() => klaviyoInputs.isoDateTime({ value: '2026-02-30T10:00:00Z', label: 'Time' })).toThrow('ISO 8601');
    expect(klaviyoInputs.isoDateTime({ value: '2028-02-29T10:00:00Z', label: 'Time' })).toBe('2028-02-29T10:00:00Z');
    expect(() => klaviyoInputs.isoDateTime({ value: '2026-01-15T24:00:00Z', label: 'Time' })).toThrow('ISO 8601');
    expect(() => klaviyoInputs.isoDateTime({ value: { at: 'x' }, label: 'Time' })).toThrow('Time must be a single text value');
    expect(klaviyoInputs.isoDateTime({ value: ['2026-01-15T10:00:00Z'], label: 'Time' })).toBe('2026-01-15T10:00:00Z');
    expect(normalizePhone('+44 (0)20 7946 0958')).toBe('+442079460958');
    expect(normalizePhone('0044 (0) 20 7946 0958')).toBe('+442079460958');
    expect(normalizePhone('00 44 20 7946 0958')).toBe('+442079460958');
    expect(normalizePhone('44 (0) 20 7946 0958')).toBe('+442079460958');
    expect(klaviyoInputs.isoDateTime({ value: [], label: 'Time' })).toBeUndefined();
    expect(klaviyoInputs.profileAttributes({ latitude: ' ', longitude: 0 })).toEqual({ location: { longitude: 0 } });
  });

  test('normalizePhone strips separators and adds a missing +', () => {
    expect(normalizePhone('1 (500) 555-0006')).toBe('+15005550006');
    expect(normalizePhone('+44 20.7946.0000')).toBe('+442079460000');
  });
});

const AUTH: { type: AppConnectionType.SECRET_TEXT; secret_text: string } = { type: AppConnectionType.SECRET_TEXT, secret_text: 'pk_test' };

const SERVER = { apiUrl: 'http://localhost:3000/api/', publicUrl: 'http://localhost:4200/', token: 't' };

const PROJECT = { id: 'p', externalId: async () => undefined };

const FLOWS = { list: async () => ({ data: [], next: null, previous: null }), current: { id: 'f', version: { id: 'v' } } };

const STEP = { name: 's' };

type Reply = { status: number; body: unknown };
