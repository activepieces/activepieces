/**
 * @vitest-environment jsdom
 */
import {
  AuthenticationResponse,
  PlatformRole,
  UserStatus,
} from '@activepieces/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { emailChangeApi } from '@/api/email-change-api';
import { emailChangeMutations } from '@/hooks/email-change-hooks';
import { authenticationSession } from '@/lib/authentication-session';

describe('emailChangeMutations.useConfirm', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('saves the new session even when the dialog closes before the server answers', async () => {
    const { answer, saveResponse } = mockConfirm();
    const onDone = vi.fn();
    const { result, unmount } = renderConfirm();

    result.current.mutate(
      { email: NEW_EMAIL, code: '123456' },
      { onSuccess: onDone },
    );
    unmount();
    answer();

    await waitFor(() =>
      expect(saveResponse).toHaveBeenCalledWith(RESPONSE, false),
    );
    expect(onDone).not.toHaveBeenCalled();
  });

  it('saves the new session before the dialog moves to Done', async () => {
    const { answer, saveResponse } = mockConfirm();
    const savedBeforeDone: boolean[] = [];
    const { result } = renderConfirm();

    result.current.mutate(
      { email: NEW_EMAIL, code: '123456' },
      {
        onSuccess: () =>
          savedBeforeDone.push(saveResponse.mock.calls.length === 1),
      },
    );
    answer();

    await waitFor(() => expect(savedBeforeDone).toEqual([true]));
  });
});

function mockConfirm() {
  const pending = Promise.withResolvers<AuthenticationResponse>();
  vi.spyOn(emailChangeApi, 'confirm').mockReturnValue(pending.promise);
  vi.spyOn(authenticationSession, 'getCurrentUserId').mockReturnValue(
    RESPONSE.id,
  );
  const saveResponse = vi
    .spyOn(authenticationSession, 'saveResponse')
    .mockImplementation(() => undefined);
  return { answer: () => pending.resolve(RESPONSE), saveResponse };
}

function renderConfirm() {
  const queryClient = new QueryClient();
  return renderHook(() => emailChangeMutations.useConfirm(), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    ),
  });
}

const NEW_EMAIL = 'new@example.com';

const RESPONSE: AuthenticationResponse = {
  id: 'user-1',
  platformRole: PlatformRole.MEMBER,
  status: UserStatus.ACTIVE,
  externalId: null,
  platformId: 'platform-1',
  verified: true,
  firstName: 'View',
  lastName: 'Test',
  email: NEW_EMAIL,
  trackEvents: false,
  newsLetter: false,
  token: 'new-token',
  projectId: null,
};
