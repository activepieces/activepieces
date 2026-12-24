import { vi } from 'vitest';

export type FakeMail = {
	id: string;
	at: string;
	folder: string;
	from?: string;
	to?: string;
	attachments?: { id: string; name: string }[];
};

export type FakeGraph = {
	mails: FakeMail[];
	requests: URL[];
	beforePage: ((url: URL) => void) | null;
};

const DEFAULT_PAGE_SIZE = 10;

function json(body: unknown): Response {
	return respond({ body, status: 200 });
}

function notFound(body: unknown): Response {
	return respond({ body, status: 404 });
}

function respond({ body, status }: { body: unknown; status: number }): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { 'content-type': 'application/json' },
	});
}

function toGraph(mail: FakeMail) {
	return {
		id: mail.id,
		subject: `subject ${mail.id}`,
		receivedDateTime: mail.at,
		createdDateTime: mail.at,
		parentFolderId: mail.folder,
		hasAttachments: (mail.attachments ?? []).length > 0,
		from: { emailAddress: { address: mail.from ?? 'sender@example.com' } },
		sender: { emailAddress: { address: mail.from ?? 'sender@example.com' } },
		toRecipients: [{ emailAddress: { address: mail.to ?? 'me@example.com' } }],
	};
}

function applyQuery({ list, url }: { list: FakeMail[]; url: URL }): FakeMail[] {
	const filter = url.searchParams.get('$filter') ?? '';
	const time = /(receivedDateTime|createdDateTime) (gt|ge) (\S+)/.exec(filter);
	let out = list;
	if (time) {
		const bound = Date.parse(time[3]);
		out = out.filter((mail) =>
			time[2] === 'gt' ? Date.parse(mail.at) > bound : Date.parse(mail.at) >= bound,
		);
	}
	if (/hasAttachments eq true/.test(filter)) {
		out = out.filter((mail) => (mail.attachments ?? []).length > 0);
	}
	const orderby = url.searchParams.get('$orderby') ?? '';
	const ascending = / asc$/.test(orderby);
	return [...out].sort((a, b) =>
		ascending ? Date.parse(a.at) - Date.parse(b.at) : Date.parse(b.at) - Date.parse(a.at),
	);
}

function page({ list, url }: { list: FakeMail[]; url: URL }): Response {
	const top = Number(url.searchParams.get('$top') ?? DEFAULT_PAGE_SIZE);
	const skip = Number(url.searchParams.get('$skip') ?? 0);
	const body: Record<string, unknown> = { value: list.slice(skip, skip + top).map(toGraph) };
	if (skip + top < list.length) {
		const next = new URL(url.toString());
		next.searchParams.set('$skip', String(skip + top));
		body['@odata.nextLink'] = next.toString();
	}
	return json(body);
}

export function installFakeGraph(): FakeGraph {
	const graph: FakeGraph = { mails: [], requests: [], beforePage: null };
	vi.stubGlobal('fetch', async (input: unknown) => {
		const href =
			typeof input === 'string'
				? input
				: input instanceof URL
					? input.href
					: (input as Request).url;
		const url = new URL(href);
		graph.requests.push(url);
		const path = decodeURIComponent(url.pathname);
		const folderMatch = /^\/v1\.0\/me\/mailFolders\/([^/]+)\/messages$/.exec(path);
		if (folderMatch || path === '/v1.0/me/messages') {
			graph.beforePage?.(url);
			const scoped = folderMatch
				? graph.mails.filter((mail) => mail.folder === folderMatch[1])
				: graph.mails;
			return page({ list: applyQuery({ list: scoped, url }), url });
		}
		const attachmentMatch = /^\/v1\.0\/me\/messages\/([^/]+)\/attachments$/.exec(path);
		if (attachmentMatch) {
			const mail = graph.mails.find((candidate) => candidate.id === attachmentMatch[1]);
			return json({
				value: (mail?.attachments ?? []).map((attachment) => ({
					'@odata.type': '#microsoft.graph.fileAttachment',
					id: attachment.id,
					name: attachment.name,
					contentType: 'application/pdf',
					size: 3,
					isInline: false,
					contentBytes: Buffer.from('pdf').toString('base64'),
				})),
			});
		}
		return notFound({ error: { code: 'ErrorItemNotFound', message: `unexpected ${path}` } });
	});
	return graph;
}

export function memoryStore() {
	const data = new Map<string, string>();
	return {
		data,
		async put<T>(key: string, value: T): Promise<T> {
			data.set(key, JSON.stringify(value));
			return value;
		},
		async get<T>(key: string): Promise<T | null> {
			const raw = data.get(key);
			return raw === undefined ? null : (JSON.parse(raw) as T);
		},
		async delete(key: string): Promise<void> {
			data.delete(key);
		},
	};
}

export const fakeAuth = { access_token: 'token', props: {} };
export const fakeFiles = { write: async ({ fileName }: { fileName: string }) => `file://${fileName}` };
