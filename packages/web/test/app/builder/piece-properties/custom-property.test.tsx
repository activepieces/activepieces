// @vitest-environment jsdom
import { PropertyType } from '@activepieces/pieces-framework';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const setInsertMentionHandler = vi.fn();

vi.mock('@/app/builder/builder-hooks', () => ({
  useOptionalBuilderStateContext: (
    selector: (state: {
      setInsertMentionHandler: typeof setInsertMentionHandler;
    }) => unknown,
  ) => selector({ setInsertMentionHandler }),
}));
vi.mock('@/components/providers/embed-provider', () => ({
  useEmbedding: () => ({ embedState: { isEmbedded: false } }),
}));
vi.mock('@/features/projects', () => ({
  projectCollectionUtils: {
    useCurrentProject: () => ({ project: { id: 'project-1' } }),
  },
}));

import CustomProperty from '@/app/builder/piece-properties/custom-property';

const registerOnFocusCode = `(params) => {
  const input = document.createElement('input');
  input.setAttribute('data-testid', 'custom-input');
  input.addEventListener('focus', () => params.setInsertMentionHandler(() => undefined));
  document.getElementById(params.containerId).appendChild(input);
}`;

describe('CustomProperty', () => {
  it('lets custom code register a Data Selector insert handler', () => {
    render(
      <CustomProperty
        value=""
        onChange={() => undefined}
        code={registerOnFocusCode}
        disabled={false}
        property={{
          displayName: 'Condition',
          required: false,
          type: PropertyType.CUSTOM,
          code: registerOnFocusCode,
          valueSchema: undefined,
        }}
      />,
    );
    screen.getByTestId('custom-input').focus();

    expect(setInsertMentionHandler).toHaveBeenCalledWith(expect.any(Function));
  });
});
