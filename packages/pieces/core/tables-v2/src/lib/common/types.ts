import { TableV2Field, TableV2FilterGroupOperator, TableV2FilterOperator, TableV2SortOrder } from '@activepieces/pieces-framework';

export enum TablesV2InputMode {
  SIMPLE = 'SIMPLE',
  JSON = 'JSON',
}

export enum TablesV2FilterMode {
  SIMPLE = 'SIMPLE',
  ADVANCED = 'ADVANCED',
}

export enum TablesV2Retry {
  BUSY_ONLY = 'BUSY_ONLY',
  READ = 'READ',
}

export type TablesV2Server = {
  apiUrl: string;
  token: string;
};

export type TablesV2FieldWithOptions = TableV2Field & {
  options?: { id: string; value: string }[];
};

export type TablesV2Page<T> = {
  data: T[];
  next: string | null;
};

export type TablesV2FilterCondition =
  | { fieldExternalId: string; operator: TableV2FilterOperator.EXISTS | TableV2FilterOperator.NOT_EXISTS }
  | { fieldExternalId: string; operator: TableV2FilterOperator; value: string | string[] };

export type TablesV2FilterGroup = {
  operator: TableV2FilterGroupOperator;
  items: (TablesV2FilterCondition | TablesV2FilterGroup)[];
};

export type TablesV2SortKey = {
  fieldExternalId: string;
  order: TableV2SortOrder;
};

export type TablesV2ListRecordsRequest = {
  filters?: unknown;
  sort?: TablesV2SortKey[];
  fieldExternalIds?: string[];
};

export type TablesV2FormattedRecord = {
  id: string;
  created: string;
  updated: string;
  fields: Record<string, { name: string; value: unknown }>;
};
