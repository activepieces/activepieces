import { ErrorCode, isNil, SignInMethod } from '@activepieces/core-utils';
import { t } from 'i18next';
import { z } from 'zod';

import { api } from '@/lib/api';

function fromError({
  error,
  attempted,
  email,
}: FromErrorParams): SignInRefusal | null {
  if (!api.isError(error)) {
    return null;
  }
  const body = RefusalBody.safeParse(error.response?.data);
  if (!body.success) {
    return null;
  }
  const details = RefusalDetails.safeParse(body.data.params);
  return { attempted, email, details: details.success ? details.data : null };
}

function showEmailRefusal({
  error,
  email,
  onRefused,
  onUnreadable,
}: ShowEmailRefusalParams): void {
  const refusal = fromError({ error, attempted: 'EMAIL', email });
  if (isNil(refusal)) {
    onUnreadable(t("Your organization doesn't allow this sign-in method"));
    return;
  }
  onRefused(refusal);
}

function fromLocationState(state: unknown): SignInRefusal | null {
  const parsed = LocationState.safeParse(state);
  return parsed.success ? parsed.data.refusal : null;
}

export const signInRefusal = { fromError, showEmailRefusal, fromLocationState };

const RefusalDetails = z.object({
  platformName: z.string(),
  allowedMethods: z.array(
    z.enum(['EMAIL', 'GOOGLE', 'SAML'] satisfies [
      SignInMethod,
      ...SignInMethod[],
    ]),
  ),
});

const RefusalBody = z.object({
  code: z.literal(ErrorCode.SIGN_IN_METHOD_NOT_ALLOWED),
  params: z.unknown(),
});

const SignInRefusal = z.object({
  attempted: z.enum(['EMAIL', 'GOOGLE'] satisfies [
    SignInMethod,
    ...SignInMethod[],
  ]),
  email: z.string().nullable(),
  details: RefusalDetails.nullable(),
});

const LocationState = z.object({ refusal: SignInRefusal });

type FromErrorParams = {
  error: unknown;
  attempted: SignInRefusal['attempted'];
  email: string | null;
};

type ShowEmailRefusalParams = {
  error: unknown;
  email: string;
  onRefused: (refusal: SignInRefusal) => void;
  onUnreadable: (message: string) => void;
};

export type SignInRefusal = z.infer<typeof SignInRefusal>;
