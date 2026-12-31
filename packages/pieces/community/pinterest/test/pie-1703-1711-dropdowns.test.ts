import { afterEach, describe, expect, test, vi } from 'vitest';
import { listPins } from '../src/lib/actions/list-pins';
import {
  adAccountIdDropdown,
  boardIdDropdown,
  boardSectionIdDropdown,
  pinIdDropdown,
  pinIdMultiSelectDropdown,
} from '../src/lib/common/props';
import { pinterestTest } from './pinterest-test-helpers';

const PIN_DROPDOWNS = [
  { name: 'Pin', dropdown: pinIdDropdown },
  { name: 'Product Tag Pins', dropdown: pinIdMultiSelectDropdown },
];

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
describe('PIE-1703 Board Section dropdown', () => {
  test('asks for the sections with the ad account of the step', async () => {
    const calls = pinterestTest.mockPinterest(() => ({ body: { items: [{ id: '3', name: 'Salads' }] } }));
    const state = await pinterestTest.loadDropdown({
      dropdown: boardSectionIdDropdown,
      values: { board_id: '1', ad_account_id: '77' },
    });
    expect(calls).toEqual([
      { method: 'GET', path: '/boards/1/sections', query: { ad_account_id: '77', page_size: '250' }, body: undefined },
    ]);
    expect(state).toEqual({ disabled: false, options: [{ label: 'Salads', value: '3' }] });
  });

  test('sends no ad account when the step has none', async () => {
    const calls = pinterestTest.mockPinterest(() => ({ body: { items: [] } }));
    await pinterestTest.loadDropdown({ dropdown: boardSectionIdDropdown, values: { board_id: '1' } });
    expect(calls[0].query).toEqual({ page_size: '250' });
  });

  test('reloads when the board or the ad account changes', () => {
    expect(boardSectionIdDropdown.refreshers).toEqual(['auth', 'board_id', 'ad_account_id']);
  });
});

describe('PIE-1703 class: a dropdown that fails shows the reason', () => {
  test.each([
    { name: 'Board', dropdown: boardIdDropdown },
    { name: 'Board Section', dropdown: boardSectionIdDropdown },
    { name: 'Ad Account', dropdown: adAccountIdDropdown },
    ...PIN_DROPDOWNS,
  ])('$name', async ({ dropdown }) => {
    pinterestTest.mockPinterest(() => ({ status: 403, body: { code: 29, message: 'Not your ad account.' } }));
    const state = await pinterestTest.loadDropdown({ dropdown, values: { board_id: '1' } });
    expect(state).toMatchObject({
      disabled: true,
      options: [],
      placeholder: expect.stringMatching(/^Could not load .*Not your ad account\./),
    });
  });
});

describe('PIE-1711 ad-only and other protected Pins', () => {
  test('List Pins asks for them', async () => {
    const calls = pinterestTest.mockPinterest(() => ({ body: { items: [] } }));
    await listPins.run(
      pinterestTest.actionContext({ action: listPins, propsValue: { pin_filter: 'exclude_repins', page_size: 10, bookmark: 'b' } })
    );
    expect(calls[0].query).toEqual({
      include_protected_pins: 'true',
      pin_filter: 'exclude_repins',
      page_size: '10',
      bookmark: 'b',
    });
  });

  test.each(PIN_DROPDOWNS)('the $name dropdown asks for them', async ({ dropdown }) => {
    const calls = pinterestTest.mockPinterest(() => ({ body: { items: [] } }));
    await pinterestTest.loadDropdown({ dropdown, values: { ad_account_id: '77' }, searchValue: '' });
    expect(calls[0]).toMatchObject({
      path: '/pins',
      query: { include_protected_pins: 'true', ad_account_id: '77', page_size: '250' },
    });
  });

  test.each(PIN_DROPDOWNS)('a search in the $name dropdown does not, because Pinterest has no such option there', async ({ dropdown }) => {
    const calls = pinterestTest.mockPinterest(() => ({ body: { items: [] } }));
    await pinterestTest.loadDropdown({ dropdown, searchValue: 'salad' });
    expect(calls[0]).toMatchObject({ path: '/search/pins', query: { query: 'salad' } });
    expect(calls[0].query).not.toHaveProperty('include_protected_pins');
  });
});
