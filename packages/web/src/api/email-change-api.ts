import {
  AuthenticationResponse,
  CheckEmailChangeRequestBody,
  ConfirmEmailChangeRequestBody,
  EmailChangeEligibility,
  RequestEmailChangeCodeRequestBody,
} from '@activepieces/shared';

import { api } from '@/lib/api';

export const emailChangeApi = {
  check(request: CheckEmailChangeRequestBody) {
    return api.post<EmailChangeEligibility>(
      '/v1/users/me/email-change/check',
      request,
    );
  },
  requestCode(request: RequestEmailChangeCodeRequestBody) {
    return api.post<void>('/v1/users/me/email-change/request-code', request);
  },
  confirm(request: ConfirmEmailChangeRequestBody) {
    return api.post<AuthenticationResponse>(
      '/v1/users/me/email-change/confirm',
      request,
    );
  },
};
