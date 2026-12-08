import { describe, expect, test } from 'vitest';
import { createDealAction } from '../src/lib/actions/create-deal';
import { updateDealAction } from '../src/lib/actions/update-deal';

describe('pipedrive deal status', () => {
  test.each([
    { name: 'update-deal', action: updateDealAction },
    { name: 'create-deal', action: createDealAction },
  ])('$name offers only the statuses API v2 accepts in the body', ({ action }) => {
    const values = action.props.status.options.options.map((option) => option.value);
    expect(values).toEqual(['open', 'won', 'lost']);
  });
});
