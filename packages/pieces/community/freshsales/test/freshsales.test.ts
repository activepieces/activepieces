import { afterEach, describe, expect, test, vi } from 'vitest';
import { HttpRequest, httpClient } from '@activepieces/pieces-common';
import { AppConnectionType } from '@activepieces/pieces-framework';
import { createMockActionContext } from '../../../framework/src/lib/test';
import { addContactsToList } from '../src/lib/actions/add-contacts-to-list';
import { filteredSearch } from '../src/lib/actions/filtered-search';

const LISTS_URL = 'https://acme.myfreshworks.com/crm/sales/api/lists';

const auth = { type: AppConnectionType.BASIC_AUTH as const, username: 'acme', password: 'key_test' };

afterEach(() => {
  vi.restoreAllMocks();
});

function mockHttp(respond: (request: HttpRequest) => unknown) {
  return vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (request) => ({ status: 200, headers: {}, body: respond(request) }));
}

function pageOf(request: HttpRequest): number {
  return Number(request.queryParams?.['page'] ?? 1);
}

function listPage({ page, totalPages }: { page: number; totalPages?: number }) {
  const lists = Array.from({ length: 25 }, (_, index) => ({ id: page * 100 + index, name: `List ${page}-${index}` }));
  return { lists, meta: { total_pages: totalPages } };
}

function loadLists() {
  return addContactsToList.props.list_id.options({ auth }, createMockActionContext({ propsValue: {} }));
}

describe('marketing list dropdown', () => {
  test('loads every page', async () => {
    const spy = mockHttp((request) => listPage({ page: pageOf(request), totalPages: 3 }));
    const state = await loadLists();
    expect(state.options).toHaveLength(75);
    expect(state.placeholder).toBeUndefined();
    expect(spy.mock.calls.map(([request]) => [request.url, request.queryParams])).toEqual([
      [LISTS_URL, undefined],
      [LISTS_URL, { page: '2' }],
      [LISTS_URL, { page: '3' }],
    ]);
  });

  test('stops when Freshsales ignores the page and repeats the first one', async () => {
    const spy = mockHttp(() => listPage({ page: 1, totalPages: 3 }));
    expect((await loadLists()).options).toHaveLength(25);
    expect(spy).toHaveBeenCalledTimes(2);
  });

  test('makes one request when the response has no page count', async () => {
    const spy = mockHttp(() => listPage({ page: 1 }));
    expect((await loadLists()).options).toHaveLength(25);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  test('keeps the lists already loaded when a later page fails, and says so', async () => {
    mockHttp((request) => {
      if (pageOf(request) > 1) {
        throw new Error('socket hang up');
      }
      return listPage({ page: 1, totalPages: 3 });
    });
    expect(await loadLists()).toMatchObject({ disabled: false, placeholder: 'Showing the first 25' });
  });

  test('stops at 20 pages and says so', async () => {
    const spy = mockHttp((request) => listPage({ page: pageOf(request), totalPages: 40 }));
    expect(await loadLists()).toMatchObject({ placeholder: 'Showing the first 500' });
    expect(spy).toHaveBeenCalledTimes(20);
  });

  test('shows the error when the first page fails', async () => {
    mockHttp(() => {
      throw new Error('socket hang up');
    });
    expect(await loadLists()).toEqual({ disabled: true, options: [], placeholder: 'socket hang up' });
  });
});

describe('filtered search values', () => {
  test.each([
    { value: 'Acme, Inc', value_has_comma: undefined, sent: ['Acme', 'Inc'] },
    { value: 'Acme, Inc', value_has_comma: false, sent: ['Acme', 'Inc'] },
    { value: 'Acme, Inc', value_has_comma: true, sent: 'Acme, Inc' },
    { value: 'Acme', value_has_comma: true, sent: 'Acme' },
    { value: 'Acme', value_has_comma: undefined, sent: 'Acme' },
  ])('sends "$value" with the comma switch $value_has_comma', async ({ value, value_has_comma, sent }) => {
    const spy = mockHttp(() => ({ sales_accounts: [], meta: { total: 0 } }));
    const filters = [{ attribute: 'name', operator: 'is_in', value, value_has_comma }];
    await filteredSearch.run({
      ...createMockActionContext({ propsValue: { entity: 'sales_account', filters, page: 1, per_page: 25 } }),
      auth,
    });
    expect(spy.mock.calls[0][0].body).toMatchObject({ filter_rule: [{ attribute: 'name', operator: 'is_in', value: sent }] });
  });
});
