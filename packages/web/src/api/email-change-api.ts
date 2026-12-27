import {
  AuthenticationResponse,
  CheckEmailChangeAddressRequestBody,
  ConfirmEmailChangeRequestBody,
  EmailChangeAddressCheck,
  EmailChangeEligibility,
  RequestEmailChangeCodeRequestBody,
} from '@activepieces/shared';

import { api } from '@/lib/api';

export const emailChangeApi = {
  check() {
    return api.post<EmailChangeEligibility>('/v1/users/me/email-change/check');
  },
  checkAddress(request: CheckEmailChangeAddressRequestBody) {
    return api.post<EmailChangeAddressCheck>(
      '/v1/users/me/email-change/check-address',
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
