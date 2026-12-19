import type { AppConnectionType } from '@activepieces/pieces-framework';

export type BirdAuthValue =
  | {
      type: AppConnectionType.SECRET_TEXT;
      secret_text: string;
    }
  | {
      type:
        | AppConnectionType.OAUTH2
        | AppConnectionType.CLOUD_OAUTH2
        | AppConnectionType.PLATFORM_OAUTH2;
      access_token: string;
    };

export type BirdWorkspace = { name?: string };

export type BirdTemplate = {
  id?: string;
  name?: string;
  slug?: string;
  status?: string;
  live_version_id?: string | null;
  default_language?: string;
  available_languages?: string[];
};

export type BirdTemplateVersion = {
  variables?: BirdTemplateVariable[];
};

export type BirdTemplateVariable = {
  key: string;
  required?: boolean;
  system?: boolean;
  constraint?: string;
};

export type BirdPage<T> = {
  data?: T[];
  next_cursor?: string | null;
};

export type BirdTag = { name: string; value: string };

export type BirdQuery = Record<string, string | string[] | undefined>;
