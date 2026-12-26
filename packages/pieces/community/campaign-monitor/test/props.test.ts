import { afterEach, describe, expect, it, vi } from 'vitest';
import { httpClient } from '@activepieces/pieces-common';
import { AppConnectionType } from '@activepieces/pieces-framework';
import { customFields, listId } from '../src/lib/common/props';

const auth = {
  type: AppConnectionType.SECRET_TEXT,
  secret_text: 'key',
} as const;

describe('customFields', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders Country and USState as dropdowns when options are returned', async () => {
    mockCustomFields({ country: ['Australia', 'Jordan'], state: ['Alaska'] });

    const fields = await customFields.props(
      { auth, listId: 'list-1' },
      createContext()
    );

    expect(fields['[Country]']).toMatchObject({
      type: 'STATIC_DROPDOWN',
      displayName: 'Country',
      options: {
        options: [
          { label: 'Australia', value: 'Australia' },
          { label: 'Jordan', value: 'Jordan' },
        ],
      },
    });
    expect(fields['[State]']).toMatchObject({
      type: 'STATIC_DROPDOWN',
      displayName: 'State',
      options: { options: [{ label: 'Alaska', value: 'Alaska' }] },
    });
  });

  it('renders Country and USState as text when no options are returned', async () => {
    mockCustomFields({ country: [], state: [] });

    const fields = await customFields.props(
      { auth, listId: 'list-1' },
      createContext()
    );

    expect(fields['[Country]']).toMatchObject({
      type: 'SHORT_TEXT',
      displayName: 'Country',
    });
    expect(fields['[State]']).toMatchObject({
      type: 'SHORT_TEXT',
      displayName: 'State',
    });
  });
});

describe('listId options', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('asks for a client when the account is connected', async () => {
    const sendRequest = vi.spyOn(httpClient, 'sendRequest');

    const state = await listId.options({ auth }, createContext());

    expect(state).toEqual({
      disabled: true,
      placeholder: 'Select a client first.',
      options: [],
    });
    expect(sendRequest).not.toHaveBeenCalled();
  });

  it('asks for the account when it is not connected', async () => {
    const state = await listId.options({}, createContext());

    expect(state.placeholder).toBe('Connect your account first.');
  });
});

function mockCustomFields({
  country,
  state,
}: {
  country: string[];
  state: string[];
}) {
  vi.spyOn(httpClient, 'sendRequest').mockImplementation(async () => ({
    status: 200,
    headers: {},
    body: [
      {
        FieldName: 'Country',
        Key: '[Country]',
        DataType: 'Country',
        FieldOptions: country,
      },
      {
        FieldName: 'State',
        Key: '[State]',
        DataType: 'USState',
        FieldOptions: state,
      },
    ],
  }));
}

function createContext() {
  return {
    server: { apiUrl: '', publicUrl: '', token: '' },
    project: { id: 'project-1', externalId: vi.fn() },
    flows: { list: vi.fn(), current: { id: 'flow', version: { id: 'v1' } } },
    connections: { get: vi.fn() },
  };
}
