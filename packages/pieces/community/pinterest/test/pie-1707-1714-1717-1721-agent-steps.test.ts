import { afterEach, describe, expect, test, vi } from 'vitest';
import { getPinAnalytics } from '../src/lib/actions/get-pin-analytics';
import { getTopPinsAnalytics } from '../src/lib/actions/get-top-pins-analytics';
import { getTopVideoPinsAnalytics } from '../src/lib/actions/get-top-video-pins-analytics';
import { getUserAccountAnalytics } from '../src/lib/actions/get-user-account-analytics';
import { listFollowing } from '../src/lib/actions/list-following';
import { listPinProductTags } from '../src/lib/actions/list-pin-product-tags';
import { updateBoardDetails } from '../src/lib/actions/update-board-details';
import { pinterestTest } from './pinterest-test-helpers';

const RANGE = { start_date: '2026-01-01', end_date: '2026-01-31' };

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
describe('PIE-1707 List Following', () => {
  test('asks only for accounts that are followed directly', async () => {
    const calls = pinterestTest.mockPinterest(() => ({ body: { items: [{ username: 'jane', type: 'user' }], bookmark: null } }));
    const output = await listFollowing.run(
      pinterestTest.actionContext({ action: listFollowing, propsValue: { feed_type: undefined, page_size: 5, bookmark: 'b' } })
    );
    expect(calls[0].query).toEqual({ explicit_following: 'true', page_size: '5', bookmark: 'b' });
    expect(output).toEqual({ items: [{ username: 'jane', type: 'user' }], count: 1, bookmark: null });
  });

  test('does not promise a follower count', () => {
    expect(listFollowing.aiMetadata?.description).not.toMatch(/follower count/);
    expect(listPinProductTags.aiMetadata?.description).not.toMatch(/position/);
  });
});

describe('PIE-1714 Update Board Details', () => {
  test('offers exactly the two values Pinterest accepts for an update', () => {
    expect(updateBoardDetails.props.privacy.options.options.map(({ value }) => value)).toEqual(['PUBLIC', 'SECRET']);
  });
});

describe('PIE-1717 Get Pin Analytics', () => {
  test('lists the lifetime totals next to the summary', () => {
    const [all] = getPinAnalytics.outputSchema?.fields ?? [];
    const children = all.children ?? [];
    expect(children.map(({ key }) => key)).toEqual(['summary_metrics', 'lifetime_metrics', 'daily_metrics']);
    expect(children[1].dynamicKey).toBe(true);
    expect(children[0].description).toMatch(/Lifetime Metrics/);
  });
});

describe('PIE-1721 Source', () => {
  const steps = [
    { name: 'Get Top Pins', props: getTopPinsAnalytics.props, aiMetadata: getTopPinsAnalytics.aiMetadata, run: runTopPins },
    { name: 'Get Top Video Pins', props: getTopVideoPinsAnalytics.props, aiMetadata: getTopVideoPinsAnalytics.aiMetadata, run: runTopVideoPins },
    { name: 'Get Account Analytics', props: getUserAccountAnalytics.props, aiMetadata: getUserAccountAnalytics.aiMetadata, run: runAccount },
  ];

  test.each(steps)('$name offers it as optional and tells an agent the values', ({ props, aiMetadata }) => {
    expect(props.source.required).toBe(false);
    expect(props.source.options.options.map(({ value }) => value)).toEqual(['ALL', 'YOUR_PINS', 'OTHER_PINS']);
    expect(aiMetadata?.description).toMatch(/YOUR_PINS.*OTHER_PINS/);
  });

  test.each(steps)('$name sends the chosen source, and nothing when it is empty', async ({ run }) => {
    const calls = pinterestTest.mockPinterest(() => ({ body: {} }));
    await run('YOUR_PINS');
    await run(undefined);
    expect(calls[0].query).toMatchObject({ ...RANGE, source: 'YOUR_PINS' });
    expect(calls[1].query).not.toHaveProperty('source');
  });
});

function runTopPins(source: string | undefined) {
  return getTopPinsAnalytics.run(
    pinterestTest.actionContext({ action: getTopPinsAnalytics, propsValue: { ...RANGE, sort_by: 'SAVE', num_of_pins: undefined, source } })
  );
}

function runTopVideoPins(source: string | undefined) {
  return getTopVideoPinsAnalytics.run(
    pinterestTest.actionContext({ action: getTopVideoPinsAnalytics, propsValue: { ...RANGE, sort_by: 'SAVE', num_of_pins: undefined, source } })
  );
}

function runAccount(source: string | undefined) {
  return getUserAccountAnalytics.run(
    pinterestTest.actionContext({ action: getUserAccountAnalytics, propsValue: { ...RANGE, metric_types: undefined, source } })
  );
}
