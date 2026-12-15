import { api } from '@/lib/api';

type DiscoverSamlRequest = {
  domain: string;
  captchaToken?: string;
};

export const samlSsoApi = {
  discover({ domain, captchaToken }: DiscoverSamlRequest) {
    return api.post<{ platformId: string | null }>('/v1/authn/saml/discover', {
      domain,
      captchaToken,
    });
  },
};
