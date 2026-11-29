import { beforeEach, describe, expect, it, vi } from 'vitest';

const { toastMock, reportMock } = vi.hoisted(() => ({
  toastMock: { success: vi.fn() },
  reportMock: vi.fn(),
}));

vi.mock('sonner', () => ({ toast: toastMock }));

vi.mock('@/lib/error-reporting', () => ({
  errorReporting: { report: reportMock },
}));

vi.mock('i18next', () => ({
  t: (key: string, values?: Record<string, string>) =>
    Object.entries(values ?? {}).reduce(
      (text, [name, value]) => text.replace(`{${name}}`, value),
      key,
    ),
}));

import { successToast } from '@/lib/success-toast';

beforeEach(() => {
  vi.clearAllMocks();
});

describe('successToast.show', () => {
  it('names the item with the verb', () => {
    successToast.show({
      success: { verb: 'created', name: '  Sales team  ' },
      variables: undefined,
      data: undefined,
    });

    expect(toastMock.success).toHaveBeenCalledWith('Sales team created', {
      id: 'Sales team created',
    });
  });

  it('truncates names longer than 60 characters', () => {
    successToast.show({
      success: { verb: 'deleted', name: 'a'.repeat(61) },
      variables: undefined,
      data: undefined,
    });

    const message = `${'a'.repeat(60)}… deleted`;
    expect(toastMock.success).toHaveBeenCalledWith(message, { id: message });
  });

  it('keeps names of exactly 60 characters whole', () => {
    successToast.show({
      success: { verb: 'saved', name: 'b'.repeat(60) },
      variables: undefined,
      data: undefined,
    });

    const message = `${'b'.repeat(60)} saved`;
    expect(toastMock.success).toHaveBeenCalledWith(message, { id: message });
  });

  it('resolves the message from the mutation variables and data', () => {
    successToast.show({
      success: (variables: { name: string }, data: { id: string }) => ({
        verb: 'updated',
        name: `${variables.name} ${data.id}`,
      }),
      variables: { name: 'Tier' },
      data: { id: '7' },
    });

    expect(toastMock.success).toHaveBeenCalledWith('Tier 7 updated', {
      id: 'Tier 7 updated',
    });
  });

  it('reports a throwing resolver instead of throwing', () => {
    const error = new Error('boom');

    expect(() =>
      successToast.show({
        success: () => {
          throw error;
        },
        variables: undefined,
        data: undefined,
      }),
    ).not.toThrow();
    expect(toastMock.success).not.toHaveBeenCalled();
    expect(reportMock).toHaveBeenCalledWith({
      error,
      source: 'success-toast',
    });
  });

  it.each(['', '   ', undefined, 42])(
    'shows no toast for the name %j',
    (name) => {
      successToast.show({
        success: { verb: 'deleted', name: name as string },
        variables: undefined,
        data: undefined,
      });

      expect(toastMock.success).not.toHaveBeenCalled();
      expect(reportMock).not.toHaveBeenCalled();
    },
  );

  it('shows nothing without success meta', () => {
    successToast.show({ success: undefined, variables: {}, data: {} });

    expect(toastMock.success).not.toHaveBeenCalled();
  });
});
