import {
	AuthenticationType,
	HttpMessageBody,
	HttpMethod,
	HttpRequest,
	QueryParams,
	httpClient,
} from '@activepieces/pieces-common';
import { JiraAuth } from '../../auth';
import { isNil } from '@activepieces/pieces-framework';
import { JiraSearchResponse, JiraUser } from './types';

export async function sendJiraRequest(request: HttpRequest & { auth: JiraAuth }) {
	return httpClient.sendRequest({
		...request,
		url: `${request.auth.props.instanceUrl}/rest/api/3/${request.url}`,
		authentication: {
			type: AuthenticationType.BASIC,
			username: request.auth.props.email,
			password: request.auth.props.apiToken,
		},
	});
}

export async function getUsers({ auth, query }: { auth: JiraAuth; query?: string }): Promise<JiraUser[]> {
	const search = query?.trim();
	const response = await sendJiraRequest({
		url: search ? 'user/search' : 'users/search',
		method: HttpMethod.GET,
		auth,
		queryParams: {
			maxResults: String(USERS_PAGE_SIZE),
			...(search ? { query: search } : {}),
		},
	});

	return response.body as JiraUser[];
}

export async function getProjects(auth: JiraAuth): Promise<JiraProject[]> {

	const response = await jiraPaginatedApiCall<JiraProject,'values'>({
		auth,
		method:HttpMethod.GET,
		resourceUri:'/project/search',
		propertyName:'values'
	})

	return response;
}

export async function getIssueTypes({ auth, projectId }: { auth: JiraAuth; projectId: string }) {
	const response = await sendJiraRequest({
		url: 'issuetype/project',
		method: HttpMethod.GET,
		auth: auth,
		queryParams: {
			projectId,
		},
	});

	return response.body as any[];
}

export async function getPriorities({ auth }: { auth: JiraAuth }) {
	const response = await sendJiraRequest({
		url: 'priority',
		method: HttpMethod.GET,
		auth: auth,
	});

	return response.body as any[];
}

export async function sanitizeJqlQuery({ auth, jql }: { auth: JiraAuth; jql: string }): Promise<string> {
	const sanitizeResult = await jiraApiCall<{
		queries: {
			initialQuery: string;
			sanitizedQuery?: string;
			errors?: { errorMessages?: string[] };
		}[];
	}>({
		auth,
		method: HttpMethod.POST,
		resourceUri: '/jql/sanitize',
		body: { queries: [{ query: jql }] },
	});
	const result = sanitizeResult.queries[0];
	if (isNil(result?.sanitizedQuery)) {
		const reasons = result?.errors?.errorMessages ?? [];
		throw new Error(`Invalid JQL: ${reasons.length > 0 ? reasons.join(' ') : jql}`);
	}
	return result.sanitizedQuery;
}

export async function executeJql({
	auth,
	jql,
	sanitizeJql,
	url,
	method,
	queryParams,
	body,
}: {
	auth: JiraAuth;
	jql: string;
	sanitizeJql: boolean;
	url: string;
	method: HttpMethod;
	queryParams?: QueryParams;
	body?: HttpMessageBody;
}) {
	const reqJql = sanitizeJql ? await sanitizeJqlQuery({ auth, jql }) : jql;

	const response = await sendJiraRequest({
		auth,
		url,
		method,
		body: {
			...body,
			jql: reqJql,
		},
		queryParams,
	});
	return response.body;
}

export async function searchIssuesByJql({
	auth,
	jql,
	maxResults,
	sanitizeJql,
	nextPageToken,
	fields,
	expand,
}: {
	auth: JiraAuth;
	jql: string;
	maxResults: number;
	sanitizeJql: boolean;
	nextPageToken?: string;
	fields?: string[];
	expand?: string[];
}): Promise<JiraSearchResponse> {
	const bodyPayload: Record<string, any> = { maxResults };
	if (nextPageToken) bodyPayload['nextPageToken'] = nextPageToken;
	
	// Clean the array by removing any empty, null, or whitespace-only items
  	const cleanedFields = fields?.filter((f) => f && f.trim().length > 0) || [];

	if (cleanedFields.length > 0) {
		bodyPayload['fields'] = cleanedFields;
	} else {
		bodyPayload['fields'] = ['*navigable'];
	}
	
	if (expand && expand.length > 0) {
		bodyPayload['expand'] = expand.join(','); 
	}

	const searchResult = (await executeJql({
		auth,
		url: 'search/jql',
		method: HttpMethod.POST,
		jql,
		body: bodyPayload,
		sanitizeJql,
	})) as JiraSearchResponse;

	return searchResult;
}

export async function createJiraIssue(data: CreateIssueParams) {
	const fields: any = {
		project: {
			id: data.projectId,
		},
		summary: data.summary,
		issuetype: {
			id: data.issueTypeId,
		},
	};
	if (data.assignee) fields.assignee = { id: data.assignee };
	if (data.priority) fields.priority = { id: data.priority };
	if (data.description)
		fields.description = {
			content: [
				{
					content: [
						{
							text: data.description,
							type: 'text',
						},
					],
					type: 'paragraph',
				},
			],
			type: 'doc',
			version: 1,
		};

	if (data.parentKey) {
		fields.parent = { key: data.parentKey };
	}

	const response = await sendJiraRequest({
		url: 'issue',
		method: HttpMethod.POST,
		auth: data.auth,
		body: {
			fields: fields,
		},
	});
	return response.body;
}

export async function updateJiraIssue(data: UpdateIssueParams) {
	const fields: any = {};
	if (data.summary) fields.summary = data.summary;
	if (data.issueTypeId) fields.issuetype = { id: data.issueTypeId };
	if (data.assignee) fields.assignee = { id: data.assignee };
	if (data.priority) fields.priority = { id: data.priority };
	if (data.description)
		fields.description = {
			content: [
				{
					content: [
						{
							text: data.description,
							type: 'text',
						},
					],
					type: 'paragraph',
				},
			],
			type: 'doc',
			version: 1,
		};

	if (data.parentKey) {
		fields.parent = { key: data.parentKey };
	}

	const response = await sendJiraRequest({
		url: `issue/${data.issueId}`,
		method: HttpMethod.PUT,
		auth: data.auth,
		queryParams: {
			returnIssue: 'true',
		},
		body: {
			fields: fields,
		},
	});
	return response.body;
}
export interface JiraIssueType {
	id: string;
	description: string;
	name: string;
}

export interface JiraProject {
	id: string;
	key: string;
	name: string;
	expand: string;
	self: string;
	projectTypeKey: string;
	simplified: boolean;
	style: string;
	isPrivate: boolean;
	properties: any;
}

export interface CreateIssueParams {
	auth: JiraAuth;
	projectId: string;
	summary: string;
	description?: string;
	issueTypeId: string;
	assignee?: string;
	priority?: string;
	parentKey?: string;
}

export interface UpdateIssueParams {
	auth: JiraAuth;
	issueId?: string;
	summary?: string;
	description?: string;
	issueTypeId: string;
	assignee?: string;
	priority?: string;
	parentKey?: string;
}
export type RequestParams = Record<string, string | number | string[] | undefined>;

export type JiraApiCallParams = {
	auth:JiraAuth,
	method: HttpMethod;
	resourceUri: string;
	query?: RequestParams;
	body?: any;
};

export async function jiraApiCall<T extends HttpMessageBody>({
	auth,
	method,
	resourceUri,
	query,
	body,
}: JiraApiCallParams): Promise<T> {
	const baseUrl = `${auth.props.instanceUrl}/rest/api/3`;
	const qs: QueryParams = {};
	if (query) {
		for (const [key, value] of Object.entries(query)) {
			if (value !== null && value !== undefined) {
				qs[key] = String(value);
			}
		}
	}

	const request: HttpRequest = {
		method,
		url: baseUrl + resourceUri,
		queryParams: qs,
		body,
		authentication: {
			type: AuthenticationType.BASIC,
			username:auth.props.email,
			password:auth.props.apiToken,
		},
	};

	const response = await httpClient.sendRequest<T>(request);
	return response.body;
}

export async function jiraPaginatedApiCall<T extends HttpMessageBody, K extends string>({
	auth,
	method,
	resourceUri,
	query,
	body,
	propertyName,
}: JiraApiCallParams & { propertyName: K }): Promise<T[]> {
	const qs = query ? query : {};

	qs['startAt'] = 0;
	qs['maxResults'] = 100;

	const resultData: T[] = [];
	let hasMore = true;

	type PaginatedResponse<T, K extends string> = {
		startAt: number;
		maxResults: number;
		total: number;
		isLast?: boolean;
	} & Record<K, T[]>;

	do {
		const response = await jiraApiCall<PaginatedResponse<T, K>>({
			auth,
			method,
			resourceUri,
			query: qs,
			body,
		});

		if (isNil(response[propertyName])) {
			break;
		}

		if (Array.isArray(response[propertyName])) {
			resultData.push(...response[propertyName]);
		}

		qs['startAt'] += 100;
		hasMore =
			response.isLast === undefined
				? response.startAt + response.maxResults < response.total
				: !response.isLast;
	} while (hasMore);

	return resultData;
}

export function mapFieldNames(
  fields: Record<string, any>,
  fieldNames: Record<string, string>
) {
  const uniqueNames = uniqueFieldNames({ fieldNames: fieldNames ?? {} });
  return Object.fromEntries(
    Object.entries(fields).map(([fieldId, fieldValue]) => [uniqueNames[fieldId] ?? fieldId, fieldValue])
  );
}

export function uniqueFieldNames({ fieldNames }: { fieldNames: Record<string, string> }): Record<string, string> {
  const taken = new Set<string>();
  return Object.fromEntries(
    Object.keys(fieldNames)
      .sort((a, b) => fieldIdOrder(a) - fieldIdOrder(b) || a.localeCompare(b))
      .map((fieldId) => {
        const name = fieldNames[fieldId];
        const uniqueName = firstFreeName({ name, fieldId, taken });
        taken.add(uniqueName);
        return [fieldId, uniqueName];
      })
  );
}

function firstFreeName({ name, fieldId, taken }: { name: string; fieldId: string; taken: Set<string> }): string {
  if (!taken.has(name)) {
    return name;
  }
  const withId = `${name} (${fieldId})`;
  let candidate = withId;
  for (let suffix = 2; taken.has(candidate); suffix++) {
    candidate = `${withId} ${suffix}`;
  }
  return candidate;
}

function fieldIdOrder(fieldId: string): number {
  return fieldId.startsWith('customfield_') ? Number(fieldId.slice('customfield_'.length)) : -1;
}

export const USERS_PAGE_SIZE = 1000;
