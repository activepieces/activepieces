import type { AppConnectionType } from '@activepieces/pieces-framework';
import type {
  BlockObjectResponse,
  PartialBlockObjectResponse,
} from '@notionhq/client/build/src/api-endpoints';

export type NotionAuthValue =
  | {
      type:
        | AppConnectionType.OAUTH2
        | AppConnectionType.PLATFORM_OAUTH2
        | AppConnectionType.CLOUD_OAUTH2;
      access_token: string;
      data: Record<string, unknown>;
    }
  | { type: AppConnectionType.CUSTOM_AUTH; props: { accessToken: string } };

export type NotionGrant = {
  workspace_name?: string | null;
  owner?: { user?: { name?: string | null; person?: { email?: string } } };
};

export type NotionBotUser = { bot?: NotionGrant };

export type NotionError = {
  message?: string;
  code?: string;
  status?: number;
};

export type NotionRichText = {
  type?: string;
  plain_text?: string;
  text?: { content?: string };
};

export type NotionProperty = {
  id?: string;
  type?: string;
  has_more?: boolean;
  title?: unknown;
  rich_text?: unknown;
  select?: { name?: string } | null;
  status?: { name?: string } | null;
  multi_select?: { name?: string }[];
  date?: NotionDate | null;
  people?: NotionUser[];
  created_by?: NotionUser | null;
  last_edited_by?: NotionUser | null;
  created_time?: string | null;
  last_edited_time?: string | null;
  number?: number | null;
  checkbox?: boolean | null;
  url?: string | null;
  email?: string | null;
  phone_number?: string | null;
  files?: { name?: string; external?: { url?: string } }[];
  formula?: {
    type?: string;
    string?: string | null;
    number?: number | null;
    boolean?: boolean | null;
    date?: NotionDate | null;
  } | null;
  rollup?: {
    type?: string;
    number?: number | null;
    date?: NotionDate | null;
    array?: NotionProperty[];
  } | null;
  relation?: unknown[];
  unique_id?: { prefix?: string | null; number?: number | null } | null;
  verification?: { state?: string } | null;
  place?: {
    name?: string;
    address?: string;
    latitude?: number;
    longitude?: number;
    lat?: number;
    lon?: number;
  } | null;
};

export type NotionRecord = {
  id: string;
  object?: string;
  title?: NotionRichText[];
  url?: string;
  created_time?: string;
  last_edited_time?: string;
  archived?: boolean;
  parent?: unknown;
  icon?: NotionIcon | null;
  cover?: NotionIcon | null;
  properties?: Record<string, NotionProperty>;
};

export type NotionIcon = {
  type?: string;
  emoji?: string;
  external?: { url?: string };
  file?: { url?: string };
};

export type NotionDate = { start?: string | null; end?: string | null };

export type NotionUser = { id?: string; name?: string | null };

export type NotionTitledPage = {
  id: string;
  properties: Record<string, { title: NotionRichText[] }>;
};

export type NotionBlockWithChildren = (
  | BlockObjectResponse
  | PartialBlockObjectResponse
) & { children?: NotionBlockWithChildren[] };

export type NotionBlockWithText = NotionBlockWithChildren & {
  plain_text: string;
  children?: NotionBlockWithText[];
};

export type NotionOption = { name: string; color: string; id: string };

export type NotionDatabaseProperty = {
  id: string;
  name: string;
  type: string;
  description?: string;
  select?: { options: NotionOption[] };
  multi_select?: { options: NotionOption[] };
  status?: {
    options: NotionOption[];
    groups: (NotionOption & { option_ids: string[] })[];
  };
  relation?: {
    database_id: string;
    synced_property_id?: string;
    synced_property_name?: string;
  };
  formula?: { expression: string };
  rollup?: {
    function: string;
    relation_property_id: string;
    relation_property_name: string;
    rollup_property_id: string;
    rollup_property_name: string;
  };
  number?: { format: string };
};

export type NotionDatabase = {
  id: string;
  title?: NotionRichText[];
  description?: NotionRichText[] | null;
  properties: Record<string, NotionDatabaseProperty>;
};

export type FormStructure = {
  id: string;
  title: string;
  description: string;
  properties: Record<
    string,
    { name: string; type: string; id: string; description: string }
  >;
  propertyTypes: Record<string, string>;
  requiredFields: string[];
  selectOptions: Record<string, NotionOption[]>;
  statusOptions: Record<
    string,
    {
      options: NotionOption[];
      groups: (NotionOption & { option_ids: string[] })[];
    }
  >;
  relationConfig: Record<
    string,
    {
      database_id: string;
      synced_property_id?: string;
      synced_property_name?: string;
    }
  >;
  formulaConfig: Record<string, { expression: string }>;
  rollupConfig: Record<
    string,
    {
      function: string;
      relation_property_id: string;
      relation_property_name: string;
      rollup_property_id: string;
      rollup_property_name: string;
    }
  >;
  numberConfig: Record<string, { format: string }>;
};

export type NotionDatabaseStructure = {
  success: boolean;
  database: NotionDatabase;
  formStructure: FormStructure;
  summary: {
    title: string;
    totalProperties: number;
    propertyTypes: Record<string, number>;
  };
};
