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

import { SuccessMessage, successToast } from '@/lib/success-toast';

beforeEach(() => {
  vi.clearAllMocks();
});

describe('successToast.show', () => {
  it.each([
    { name: 'b'.repeat(60), shown: 'b'.repeat(60) },
    { name: 'a'.repeat(61), shown: `${'a'.repeat(60)}…` },
  ])(
    'shows names up to 60 characters whole ($name.length)',
    ({ name, shown }) => {
      successToast.show({
        success: { verb: 'saved', name },
        variables: undefined,
        data: undefined,
      });

      const message = `${shown} saved`;
      expect(toastMock.success).toHaveBeenCalledWith(message, { id: message });
    },
  );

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

  it.each<SuccessMessage | undefined>([
    { verb: 'deleted', name: '' },
    { verb: 'deleted', name: '   ' },
    { verb: 'deleted', name: undefined as unknown as string },
    { verb: 'deleted', name: 42 as unknown as string },
    undefined,
  ])('shows no toast for %j', (success) => {
    successToast.show({ success, variables: undefined, data: undefined });

    expect(toastMock.success).not.toHaveBeenCalled();
    expect(reportMock).not.toHaveBeenCalled();
  });
});
