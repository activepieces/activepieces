// @vitest-environment jsdom
import { ErrorCode } from '@activepieces/core-utils';
import { AxiosError, AxiosHeaders } from 'axios';
import { toast } from 'sonner';
import { describe, expect, it, vi } from 'vitest';

import { tableV2SaveErrors } from '@/features/tables-v2/lib/table-v2-save-errors';

vi.mock('i18next', () => ({ t: (key: string) => key }));
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));

describe('tableV2SaveErrors.showToast', () => {
  it('shows a translated line for a Tables error instead of the English server message', () => {
    tableV2SaveErrors.showToast(
      apiError({ status: 409, code: ErrorCode.TABLES_BUSY, message: 'English text for API users' }),
    );
    expect(shownToast()).toEqual({
      title: "Couldn't save changes",
      description: 'This Table is busy with another change. Try again in a few seconds.',
    });
  });

  it('says the record or Field may have been deleted when the server cannot find it', () => {
    tableV2SaveErrors.showToast(apiError({ status: 404, code: ErrorCode.ENTITY_NOT_FOUND }));
    expect(shownToast().description).toBe('It may have been deleted. Refresh the page.');
  });

  it('says the server could not be reached when no response came back', () => {
    tableV2SaveErrors.showToast(new AxiosError('Network Error', 'ERR_NETWORK'));
    expect(shownToast().description).toBe("Couldn't reach the server. Check your connection and try again.");
  });
});

function apiError({ status, code, message }: { status: number; code: ErrorCode; message?: string }) {
  return new AxiosError('Request failed', 'ERR_BAD_REQUEST', undefined, undefined, {
    status,
    statusText: '',
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: { code, params: { message } },
  });
}

function shownToast() {
  const [title, options] = vi.mocked(toast.error).mock.calls[0];
  return { title, description: options?.description };
}
