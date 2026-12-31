import { HttpError, httpClient, HttpMethod } from '@activepieces/pieces-common';
import * as fs from 'fs';
import FormData from 'form-data';
import {
  ServiceNowRecord,
  AttachmentMeta,
  EventList,
  WebhookSubscription,
  NotSupported,
  ServiceNowClientOptions,
  TriggerEvent,
  CatalogItem,
  CatalogOrderResult,
  JournalEntry,
  KnowledgeArticle,
  KnowledgeSearchResult,
  EmailSendResult,
} from './types';

export class ServiceNowClient {
  private baseURL: string;
  private auth: { type: 'basic' | 'bearer'; username?: string; password?: string; token?: string };

  constructor(options: ServiceNowClientOptions) {
    this.baseURL = options.instanceUrl.replace(/\/$/, '');
    this.auth = options.auth;

    if (this.auth.type === 'basic' && (!this.auth.username || !this.auth.password)) {
      throw new Error('Username and password are required for basic authentication');
    }
    if (this.auth.type === 'bearer' && !this.auth.token) {
      throw new Error('Token is required for bearer authentication');
    }
  }

  private getHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    };

    if (this.auth.type === 'basic') {
      const credentials = Buffer.from(`${this.auth.username}:${this.auth.password}`).toString('base64');
      headers['Authorization'] = `Basic ${credentials}`;
    } else if (this.auth.type === 'bearer') {
      headers['Authorization'] = `Bearer ${this.auth.token}`;
    }

    return headers;
  }

  private async makeRequest<T>(
    method: HttpMethod,
    endpoint: string,
    body?: any,
    customHeaders?: Record<string, string>
  ): Promise<T> {
    const url = `${this.baseURL}${endpoint}`;
    const headers = { ...this.getHeaders(), ...customHeaders };

    let attempt = 0;
    const maxAttempts = 3;
    const baseDelay = 500;

    while (attempt < maxAttempts) {
      try {
        const response = await httpClient.sendRequest({
          method,
          url,
          headers,
          body,
          timeout: 30000,
          retries: 0,
        });

        return response.body as T;
      } catch (error: any) {
        attempt++;
        
        if (error.response?.status === 429) {
          const retryAfter = error.response.headers?.['retry-after'];
          const delay = retryAfter ? parseInt(retryAfter) * 1000 : Math.pow(2, attempt) * baseDelay;
          
          if (attempt < maxAttempts) {
            await new Promise(resolve => setTimeout(resolve, delay));
            continue;
          }
          throw new Error(`Rate-limited, retry after ${retryAfter || 'unknown'} seconds`);
        }

        if (attempt < maxAttempts && (error.response?.status >= 500 || !error.response)) {
          const delay = Math.pow(2, attempt) * baseDelay;
          await new Promise(resolve => setTimeout(resolve, delay));
          continue;
        }

        throw this.mapError(error);
      }
    }

    throw new Error('Max retry attempts exceeded');
  }

  private mapError(error: any): Error {
    if (!error.response) {
      return new Error('Network error occurred');
    }

    const status = error.response.status;
    const data = error.response.body || error.response.data;

    switch (status) {
      case 401:
        return new Error('Invalid credentials');
      case 403:
        return new Error('Forbidden: insufficient permissions');
      case 404:
        return new Error('Not found');
      case 422:
      case 400: {
        const details = data?.error?.message || data?.message || 'Invalid request data';
        return new Error(`Validation error: ${details}`);
      }
      case 429: {
        const retryAfter = error.response.headers?.['retry-after'];
        const retryMsg = retryAfter ? ` retry after ${retryAfter} seconds` : '';
        return new Error(`Rate-limited,${retryMsg}`);
      }
      default:
        return new Error(data?.error?.message || data?.message || `ServiceNow server error (${status})`);
    }
  }

  async getRecord(
    table: string, 
    sys_id: string,
    options?: {
      sysparm_display_value?: 'true' | 'false' | 'all';
      sysparm_exclude_reference_link?: boolean;
      sysparm_fields?: string[];
      sysparm_query_no_domain?: boolean;
      sysparm_view?: 'desktop' | 'mobile' | 'both';
    }
  ): Promise<ServiceNowRecord> {
    const endpoint = `/api/now/table/${table}/${sys_id}`;
    const queryParams: Record<string, string> = {};

    if (options?.sysparm_display_value) {
      queryParams['sysparm_display_value'] = options.sysparm_display_value;
    }
    if (options?.sysparm_exclude_reference_link !== undefined) {
      queryParams['sysparm_exclude_reference_link'] = options.sysparm_exclude_reference_link.toString();
    }
    if (options?.sysparm_fields?.length) {
      queryParams['sysparm_fields'] = options.sysparm_fields.join(',');
    }
    if (options?.sysparm_query_no_domain !== undefined) {
      queryParams['sysparm_query_no_domain'] = options.sysparm_query_no_domain.toString();
    }
    if (options?.sysparm_view) {
      queryParams['sysparm_view'] = options.sysparm_view;
    }

    const response = await httpClient.sendRequest({
      method: HttpMethod.GET,
      url: `${this.baseURL}${endpoint}`,
      headers: this.getHeaders(),
      queryParams: Object.keys(queryParams).length > 0 ? queryParams : undefined,
      timeout: 30000,
      retries: 3,
    });

    const data = response.body as { result: ServiceNowRecord };
    return data.result;
  }

  async createRecord(
    table: string, 
    fields: Record<string, any>,
    options?: {
      sysparm_display_value?: 'true' | 'false' | 'all';
      sysparm_fields?: string[];
      sysparm_input_display_value?: boolean;
      sysparm_view?: 'desktop' | 'mobile' | 'both';
    }
  ): Promise<ServiceNowRecord> {
    const endpoint = `/api/now/table/${table}`;
    const queryParams: Record<string, string> = {};

    if (options?.sysparm_display_value) {
      queryParams['sysparm_display_value'] = options.sysparm_display_value;
    }
    if (options?.sysparm_fields?.length) {
      queryParams['sysparm_fields'] = options.sysparm_fields.join(',');
    }
    if (options?.sysparm_input_display_value !== undefined) {
      queryParams['sysparm_input_display_value'] = options.sysparm_input_display_value.toString();
    }
    if (options?.sysparm_view) {
      queryParams['sysparm_view'] = options.sysparm_view;
    }

    const response = await httpClient.sendRequest({
      method: HttpMethod.POST,
      url: `${this.baseURL}${endpoint}`,
      headers: this.getHeaders(),
      body: fields,
      queryParams: Object.keys(queryParams).length > 0 ? queryParams : undefined,
      timeout: 30000,
      retries: 3,
    });

    const data = response.body as { result: ServiceNowRecord };
    return data.result;
  }

  async updateRecord(
    table: string, 
    sys_id: string, 
    fields: Record<string, any>,
    options?: {
      sysparm_display_value?: 'true' | 'false' | 'all';
      sysparm_fields?: string[];
      sysparm_input_display_value?: boolean;
      sysparm_view?: 'desktop' | 'mobile' | 'both';
    }
  ): Promise<ServiceNowRecord> {
    const endpoint = `/api/now/table/${table}/${sys_id}`;
    const queryParams: Record<string, string> = {};

    if (options?.sysparm_display_value) {
      queryParams['sysparm_display_value'] = options.sysparm_display_value;
    }
    if (options?.sysparm_fields?.length) {
      queryParams['sysparm_fields'] = options.sysparm_fields.join(',');
    }
    if (options?.sysparm_input_display_value !== undefined) {
      queryParams['sysparm_input_display_value'] = options.sysparm_input_display_value.toString();
    }
    if (options?.sysparm_view) {
      queryParams['sysparm_view'] = options.sysparm_view;
    }

    const response = await httpClient.sendRequest({
      method: HttpMethod.PATCH,
      url: `${this.baseURL}${endpoint}`,
      headers: this.getHeaders(),
      body: fields,
      queryParams: Object.keys(queryParams).length > 0 ? queryParams : undefined,
      timeout: 30000,
      retries: 3,
    });

    const data = response.body as { result: ServiceNowRecord };
    return data.result;
  }

  async deleteRecord(table: string, sys_id: string): Promise<void> {
    const endpoint = `/api/now/table/${table}/${sys_id}`;
    await this.makeRequest<void>(HttpMethod.DELETE, endpoint);
  }

  async findRecord(
    table: string,
    query: string,
    options?: {
      limit?: number;
      fields?: string[];
      sysparm_display_value?: 'true' | 'false' | 'all';
      sysparm_exclude_reference_link?: boolean;
      sysparm_query_no_domain?: boolean;
      sysparm_view?: 'desktop' | 'mobile' | 'both';
    }
  ): Promise<ServiceNowRecord[]> {
    const endpoint = `/api/now/table/${table}`;
    const queryParams: Record<string, string> = {
      sysparm_query: query,
    };

    if (options?.limit) {
      queryParams['sysparm_limit'] = options.limit.toString();
    }
    if (options?.fields?.length) {
      queryParams['sysparm_fields'] = options.fields.join(',');
    }
    if (options?.sysparm_display_value) {
      queryParams['sysparm_display_value'] = options.sysparm_display_value;
    }
    if (options?.sysparm_exclude_reference_link !== undefined) {
      queryParams['sysparm_exclude_reference_link'] = options.sysparm_exclude_reference_link.toString();
    }
    if (options?.sysparm_query_no_domain !== undefined) {
      queryParams['sysparm_query_no_domain'] = options.sysparm_query_no_domain.toString();
    }
    if (options?.sysparm_view) {
      queryParams['sysparm_view'] = options.sysparm_view;
    }

    const response = await httpClient.sendRequest({
      method: HttpMethod.GET,
      url: `${this.baseURL}${endpoint}`,
      headers: this.getHeaders(),
      queryParams,
      timeout: 30000,
      retries: 3,
    });

    const data = response.body as { result: ServiceNowRecord[] };
    return data.result;
  }

  async attachFile(
    table_name: string,
    table_sys_id: string,
    file_name: string,
    content_type: string,
    filePath?: string,
    fileBase64?: string,
    encryption_context?: string
  ): Promise<AttachmentMeta> {
    if (!filePath && !fileBase64) {
      throw new Error('Either filePath or fileBase64 must be provided');
    }

    const queryParams: Record<string, string> = {
      table_name,
      table_sys_id,
      file_name,
    };

    if (encryption_context) {
      queryParams['encryption_context'] = encryption_context;
    }

    let fileData: Buffer | fs.ReadStream;
    if (filePath) {
      fileData = fs.createReadStream(filePath);
    } else {
      fileData = Buffer.from(fileBase64!.replace(/^data:[^;]+;base64,/, ''), 'base64');
    }

    const headers = {
      'Authorization': this.getHeaders()['Authorization'],
      'Accept': 'application/json',
      'Content-Type': content_type,
    };

    const response = await httpClient.sendRequest({
      method: HttpMethod.POST,
      url: `${this.baseURL}/api/now/attachment/file`,
      headers,
      body: fileData,
      queryParams,
      timeout: 120000, // Increased timeout for file uploads
      retries: 2, // Reduced retries for file uploads
    });

    const data = response.body as { result: AttachmentMeta };
    return data.result;
  }

  async listAttachments(table: string, sys_id: string): Promise<AttachmentMeta[]> {
    const endpoint = `/api/now/attachment`;
    const queryParams = {
      sysparm_query: `table_name=${table}^table_sys_id=${sys_id}`,
    };

    const response = await httpClient.sendRequest({
      method: HttpMethod.GET,
      url: `${this.baseURL}${endpoint}`,
      headers: this.getHeaders(),
      queryParams,
      timeout: 30000,
      retries: 3,
    });

    const data = response.body as { result: AttachmentMeta[] };
    return data.result;
  }

  async getAttachment(
    attachment_sys_id: string,
    accept_type = '*/*'
  ): Promise<{ data: Buffer; metadata?: string }> {
    const endpoint = `/api/now/attachment/${attachment_sys_id}/file`;
    
    const headers = {
      ...this.getHeaders(),
      'Accept': accept_type,
    };

    const response = await httpClient.sendRequest({
      method: HttpMethod.GET,
      url: `${this.baseURL}${endpoint}`,
      headers,
      responseType: 'arraybuffer',
      timeout: 120000, // Increased timeout for large file downloads
      retries: 2,
    });

    const metadata = response.headers?.['x-attachment-metadata'] as string;
    
    return {
      data: Buffer.from(response.body as ArrayBuffer),
      metadata,
    };
  }

  async pollTableEvents(
    table: string,
    since?: string,
    limit?: number,
    params?: Record<string, any>
  ): Promise<EventList> {
    const endpoint = `/api/now/table/${table}`;
    const queryParams: Record<string, string> = {};

    if (since) {
      queryParams['sysparm_query'] = `sys_updated_on>${since}`;
    }
    if (limit) {
      queryParams['sysparm_limit'] = limit.toString();
    }
    if (params) {
      Object.entries(params).forEach(([key, value]) => {
        queryParams[key] = String(value);
      });
    }

    const response = await httpClient.sendRequest({
      method: HttpMethod.GET,
      url: `${this.baseURL}${endpoint}`,
      headers: this.getHeaders(),
      queryParams,
      timeout: 30000,
      retries: 3,
    });

    const data = response.body as { result: ServiceNowRecord[] };
    
    const events: TriggerEvent[] = data.result.map(record => ({
      eventId: `${record['sys_id']}_${record['sys_updated_on']}`,
      table,
      sys_id: record['sys_id'],
      operation: since ? 'update' : 'create',
      fields: record,
      timestamp: record['sys_updated_on'] || new Date().toISOString(),
      raw: record,
    }));

    return {
      events,
      hasMore: data.result.length === (limit || 100),
      nextCursor: events.length > 0 ? events[events.length - 1].timestamp : undefined,
    };
  }

  async subscribeWebhook(
    _table: string,
    _callbackUrl: string,
    _events: string[]
  ): Promise<WebhookSubscription | NotSupported> {
    throw new NotSupported('Webhook subscriptions require manual configuration in ServiceNow Business Rules or IntegrationHub');
  }

  async unsubscribeWebhook(_subscriptionId: string): Promise<void | NotSupported> {
    throw new NotSupported('Webhook unsubscription requires manual configuration in ServiceNow Business Rules or IntegrationHub');
  }

  async getTables(): Promise<Array<{ label: string; value: string }>> {
    const endpoint = '/api/now/table/sys_db_object';
    const queryParams = {
      sysparm_query: 'ORDERBYlabel',
      sysparm_fields: 'name,label',
      sysparm_limit: '10000',
    };

    try {
      const response = await httpClient.sendRequest({
        method: HttpMethod.GET,
        url: `${this.baseURL}${endpoint}`,
        headers: this.getHeaders(),
        queryParams,
        timeout: 30000,
        retries: 3,
      });

      const data = response.body as { result: Array<{ name: string; label: string }> };
      return orderTables(data.result);
    } catch (error) {
      if (error instanceof HttpError && error.response.status === 403) {
        return COMMON_TABLES;
      }
      throw error;
    }
  }

  async getRecordsForDropdown(table: string, limit = 50): Promise<Array<{ label: string; value: string }>> {
    const endpoint = `/api/now/table/${table}`;
    const queryParams = {
      sysparm_query: 'ORDERBYDESCsys_updated_on',
      sysparm_limit: limit.toString(),
      sysparm_fields: 'sys_id,number,name,short_description,title',
      sysparm_display_value: 'true',
      sysparm_exclude_reference_link: 'true',
    };

    const response = await httpClient.sendRequest({
      method: HttpMethod.GET,
      url: `${this.baseURL}${endpoint}`,
      headers: this.getHeaders(),
      queryParams,
      timeout: 30000,
      retries: 3,
    });

    const data = response.body as { result: ServiceNowRecord[] };
    return data.result.map(record => {
      return {
        label: recordLabel(record),
        value: record['sys_id'],
      };
    });
  }

  async deleteAttachment({
    attachment_sys_id,
  }: {
    attachment_sys_id: string;
  }): Promise<void> {
    await this.makeRequest<void>(
      HttpMethod.DELETE,
      `/api/now/attachment/${attachment_sys_id}`
    );
  }

  async countRecords({
    table,
    query,
  }: {
    table: string;
    query?: string;
  }): Promise<number> {
    const endpoint = `/api/now/stats/${table}`;
    const queryParams: Record<string, string> = {
      sysparm_count: 'true',
    };
    if (query) {
      queryParams['sysparm_query'] = query;
    }

    const response = await httpClient.sendRequest({
      method: HttpMethod.GET,
      url: `${this.baseURL}${endpoint}`,
      headers: this.getHeaders(),
      queryParams,
      timeout: 30000,
      retries: 3,
    });

    const data = response.body as {
      result?: {
        stats?: { count?: string | number };
      };
    };

    const rawCount = data?.result?.stats?.count ?? 0;
    return typeof rawCount === 'number' ? rawCount : parseInt(String(rawCount), 10) || 0;
  }

  async listCatalogItems({
    limit = 50,
    query,
  }: {
    limit?: number;
    query?: string;
  } = {}): Promise<CatalogItem[]> {
    const endpoint = `/api/sn_sc/servicecatalog/items`;
    const queryParams: Record<string, string> = {
      sysparm_limit: limit.toString(),
    };
    if (query) {
      queryParams['sysparm_text'] = query;
    }

    const response = await httpClient.sendRequest({
      method: HttpMethod.GET,
      url: `${this.baseURL}${endpoint}`,
      headers: this.getHeaders(),
      queryParams,
      timeout: 30000,
      retries: 3,
    });

    const data = response.body as { result: CatalogItem[] };
    return data.result || [];
  }

  async orderCatalogItem({
    item_sys_id,
    quantity = 1,
    variables,
    requested_for,
  }: {
    item_sys_id: string;
    quantity?: number;
    variables?: Record<string, unknown>;
    requested_for?: string;
  }): Promise<CatalogOrderResult> {
    const endpoint = `/api/sn_sc/servicecatalog/items/${item_sys_id}/order_now`;
    const body: Record<string, unknown> = {
      sysparm_quantity: String(quantity),
    };
    if (variables && Object.keys(variables).length > 0) {
      body['variables'] = variables;
    }
    if (requested_for) {
      body['sysparm_requested_for'] = requested_for;
    }

    const response = await httpClient.sendRequest({
      method: HttpMethod.POST,
      url: `${this.baseURL}${endpoint}`,
      headers: this.getHeaders(),
      body,
      timeout: 60000,
      retries: 2,
    });

    const data = response.body as { result: CatalogOrderResult };
    return data.result;
  }

  async pollJournalEntries({
    table,
    elements,
    record_sys_id,
    limit = 100,
  }: {
    table: string;
    elements: string[];
    record_sys_id?: string;
    limit?: number;
  }): Promise<JournalEntry[]> {
    const endpoint = `/api/now/table/sys_journal_field`;
    const elementClause = elements
      .map((element) => `element=${element}`)
      .join('^OR');
    const filters: string[] = [`name=${table}`];
    if (elementClause) {
      filters.push(elementClause);
    }
    if (record_sys_id) {
      filters.push(`element_id=${record_sys_id}`);
    }

    const queryParams: Record<string, string> = {
      sysparm_query: `${filters.join('^')}^ORDERBYDESCsys_created_on`,
      sysparm_limit: limit.toString(),
    };

    const response = await httpClient.sendRequest({
      method: HttpMethod.GET,
      url: `${this.baseURL}${endpoint}`,
      headers: this.getHeaders(),
      queryParams,
      timeout: 30000,
      retries: 3,
    });

    const data = response.body as { result: JournalEntry[] };
    return data.result || [];
  }

  async getCatalogItem({
    item_sys_id,
  }: {
    item_sys_id: string;
  }): Promise<CatalogItem> {
    const endpoint = `/api/sn_sc/servicecatalog/items/${item_sys_id}`;

    const response = await httpClient.sendRequest({
      method: HttpMethod.GET,
      url: `${this.baseURL}${endpoint}`,
      headers: this.getHeaders(),
      timeout: 30000,
      retries: 3,
    });

    const data = response.body as { result: CatalogItem };
    return data.result;
  }

  async searchKnowledgeArticles({
    query,
    kb,
    language,
    limit = 20,
    offset = 0,
    fields,
  }: {
    query?: string;
    kb?: string;
    language?: string;
    limit?: number;
    offset?: number;
    fields?: string[];
  }): Promise<KnowledgeSearchResult> {
    const endpoint = `/api/sn_km_api/knowledge/articles`;
    const queryParams: Record<string, string> = {
      limit: limit.toString(),
      offset: offset.toString(),
    };
    if (query) {
      queryParams['query'] = query;
    }
    if (kb) {
      queryParams['kb'] = kb;
    }
    if (language) {
      queryParams['language'] = language;
    }
    if (fields && fields.length > 0) {
      queryParams['fields'] = fields.join(',');
    }

    const response = await httpClient.sendRequest({
      method: HttpMethod.GET,
      url: `${this.baseURL}${endpoint}`,
      headers: this.getHeaders(),
      queryParams,
      timeout: 30000,
      retries: 3,
    });

    return response.body as KnowledgeSearchResult;
  }

  async getKnowledgeArticle({
    article_sys_id,
    update_view,
  }: {
    article_sys_id: string;
    update_view?: boolean;
  }): Promise<KnowledgeArticle> {
    const endpoint = `/api/sn_km_api/knowledge/articles/${article_sys_id}`;
    const queryParams: Record<string, string> = {};
    if (update_view === true) {
      queryParams['update_view'] = 'true';
    }

    const response = await httpClient.sendRequest({
      method: HttpMethod.GET,
      url: `${this.baseURL}${endpoint}`,
      headers: this.getHeaders(),
      queryParams: Object.keys(queryParams).length > 0 ? queryParams : undefined,
      timeout: 30000,
      retries: 3,
    });

    const data = response.body as { result: KnowledgeArticle };
    return data.result;
  }

  async sendEmail({
    to,
    subject,
    body,
    from,
    cc,
    bcc,
  }: {
    to: string[];
    subject: string;
    body: string;
    from?: string;
    cc?: string[];
    bcc?: string[];
  }): Promise<EmailSendResult> {
    const endpoint = `/api/now/v1/email`;
    const payload: Record<string, unknown> = {
      to,
      subject,
      html: body,
    };
    if (from) {
      payload['from'] = from;
    }
    if (cc && cc.length > 0) {
      payload['cc'] = cc;
    }
    if (bcc && bcc.length > 0) {
      payload['bcc'] = bcc;
    }

    const response = await httpClient.sendRequest({
      method: HttpMethod.POST,
      url: `${this.baseURL}${endpoint}`,
      headers: this.getHeaders(),
      body: payload,
      timeout: 30000,
      retries: 3,
    });

    const data = response.body as { result?: EmailSendResult };
    return data?.result ?? (response.body as EmailSendResult);
  }
}

function orderTables(tables: Array<{ name: string; label: string }>): Array<{ label: string; value: string }> {
  const fetched = tables
    .filter(table => table.name && !HIDDEN_TABLE_PREFIXES.some(prefix => table.name.startsWith(prefix)))
    .map(table => ({
      label: `${table.label} (${table.name})`,
      value: table.name,
    }));
  const custom = fetched.filter(table => isCustomTable(table.value));
  const standard = fetched.filter(table => !isCustomTable(table.value));
  const seen = new Set<string>();

  return [...COMMON_TABLES, ...custom, ...standard]
    .filter(table => {
      if (seen.has(table.value)) {
        return false;
      }
      seen.add(table.value);
      return true;
    })
    .slice(0, MAX_TABLE_OPTIONS);
}

function recordLabel(record: ServiceNowRecord): string {
  const title = record['number'] || record['name'] || record['title'] || record['short_description'];
  if (!title) {
    return record['sys_id'];
  }
  const detail = record['short_description'];
  const label = detail && detail !== title ? `${title} – ${detail}` : title;
  return record['number'] ? label : `${label} (${record['sys_id']})`;
}

function isCustomTable(name: string): boolean {
  return name.startsWith('u_') || name.startsWith('x_');
}

const MAX_TABLE_OPTIONS = 2000;

const HIDDEN_TABLE_PREFIXES = ['sys_', 'ts_', 'v_', 'pa_'];

const COMMON_TABLES = [
  { label: 'Incident (incident)', value: 'incident' },
  { label: 'Change Request (change_request)', value: 'change_request' },
  { label: 'Problem (problem)', value: 'problem' },
  { label: 'Service Request (sc_request)', value: 'sc_request' },
  { label: 'Task (task)', value: 'task' },
  { label: 'User (sys_user)', value: 'sys_user' },
  { label: 'Group (sys_user_group)', value: 'sys_user_group' },
  { label: 'Configuration Item (cmdb_ci)', value: 'cmdb_ci' },
];