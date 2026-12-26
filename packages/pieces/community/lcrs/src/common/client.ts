// Client commun de la pièce lcrs.fr (015, T028) : en-têtes de toute requête (R2), adresse de l'API
// fixée à la construction (R23), erreurs de l'API traduites selon `shared/errors.json` (R15).
//
// Le message montré est toujours `error.message` de l'API (en français), suivi du code, des
// détails utiles (champ, limite, adresse de gestion, date de reprise) et de la conduite à tenir.
// `quota_exceeded` et `creation_limit_reached` ne sont jamais présentés comme à retenter.
import { AuthenticationType, httpClient, HttpMethod, type HttpRequest, type QueryParams } from '@activepieces/pieces-common';

/** Version de la pièce, reprise dans les en-têtes (les tests la comparent à package.json). */
export const PIECE_VERSION = '1.0.0';

/**
 * Adresse de l'API des paquets publiés. Fixée à la construction : `scripts/set-api-base.mjs` la
 * remplace dans `dist/` quand `LCRS_API_BASE` est donnée (recette locale) ; jamais lue dans
 * l'environnement à l'exécution.
 */
export const API_BASE = 'https://lcrs.fr/api/v1';

/** En-têtes de toute requête de la pièce (R2) : origine et version de l'outil. */
export const INTEGRATION_HEADERS = {
	'Lcrs-Integration': `activepieces/${PIECE_VERSION}`,
	'User-Agent': `lcrs-activepieces/${PIECE_VERSION}`,
} as const;

export { HttpMethod };

export type ErrorKind = 'auth' | 'rate_limit' | 'temporary' | 'not_found' | 'user';

/** Nature des codes qui ne sont pas des erreurs ordinaires (`user`), reprise de `shared/errors.json`. */
export const ERROR_KINDS: Readonly<Record<string, ErrorKind>> = {
	unauthenticated: 'auth',
	not_found: 'not_found',
	idempotency_in_progress: 'temporary',
	delivery_in_progress: 'temporary',
	rate_limited: 'rate_limit',
	internal_error: 'temporary',
	service_unavailable: 'temporary',
};

export const AUTH_HINT =
	'Reconnectez lcrs.fr avec une nouvelle clé API (lcrs.fr → votre workspace → Intégrations).';
export const RATE_LIMIT_HINT =
	'Trop de requêtes : l\'étape peut être relancée après le délai (option « Retry on Failure »).';
export const TEMPORARY_HINT =
	'Erreur temporaire : l\'étape peut être relancée (option « Retry on Failure »).';
export const NETWORK_MESSAGE = 'lcrs.fr est injoignable pour le moment.';

/** Erreur de l'API (ou du réseau) levée par la pièce. */
export class LcrsApiError extends Error {
	constructor(
		message: string,
		readonly status: number | undefined,
		readonly code: string | undefined,
		readonly kind: ErrorKind,
		/** Message de l'API seul, sans les détails ni la conduite à tenir. */
		readonly apiMessage: string,
		/** `error.details` de la réponse, tels quels. */
		readonly details?: unknown,
	) {
		super(message);
		this.name = 'LcrsApiError';
	}

	/** Vrai pour le débit et les erreurs temporaires (R15). */
	get retryable(): boolean {
		return this.kind === 'rate_limit' || this.kind === 'temporary';
	}
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

/** Clé API d'une connexion : texte (validation) ou valeur de connexion `{ secret_text }` (actions). */
export function apiKeyOf(auth: unknown): string {
	if (typeof auth === 'string') {
		return auth.trim();
	}
	if (isRecord(auth) && typeof auth['secret_text'] === 'string') {
		return auth['secret_text'].trim();
	}
	throw new LcrsApiError('Connexion lcrs.fr absente : ajoutez une clé API.', undefined, undefined, 'auth', 'Connexion lcrs.fr absente.');
}

/** Nature d'une erreur selon son code, à défaut selon son statut HTTP. */
export function kindOf(code: string | undefined, status: number): ErrorKind {
	if (code !== undefined && ERROR_KINDS[code] !== undefined) {
		return ERROR_KINDS[code];
	}
	if (status === 401) {
		return 'auth';
	}
	return status >= 500 ? 'temporary' : 'user';
}

/** Valeur d'un en-tête de réponse, quelle que soit sa casse. */
export function headerValue(headers: unknown, name: string): string | undefined {
	if (!isRecord(headers)) {
		return undefined;
	}
	const wanted = name.toLowerCase();
	for (const [key, value] of Object.entries(headers)) {
		if (key.toLowerCase() === wanted && value !== undefined && value !== null) {
			return Array.isArray(value) ? String(value[0]) : String(value);
		}
	}
	return undefined;
}

function jsonBody(body: unknown): unknown {
	if (typeof body !== 'string') {
		return body;
	}
	try {
		return JSON.parse(body);
	} catch {
		return body;
	}
}

function detailLines(details: unknown, message: string): string[] {
	if (Array.isArray(details)) {
		return details
			.filter(isRecord)
			.map((detail) =>
				detail['field'] !== undefined
					? `${String(detail['field'])} : ${String(detail['message'] ?? detail['code'] ?? '')}`
					: String(detail['message'] ?? ''),
			)
			.filter((line) => line.trim() !== '');
	}
	if (!isRecord(details)) {
		return [];
	}
	const labels: Array<[string, string]> = [
		['suggestion', 'Suggestion'],
		['manage_url', 'Gérer'],
		['retry_at', 'Possible de nouveau à partir du'],
		['resets_at', 'Limite renouvelée le'],
		['upgrade_plan', 'Offre avec une limite plus haute'],
	];
	// L'adresse de gestion figure déjà dans le message d'un appel d'outil (refus `max_webhooks`).
	return labels
		.filter(([key]) => details[key] !== undefined && details[key] !== null)
		.filter(([key]) => key !== 'manage_url' || !message.includes(String(details[key])))
		.map(([key, label]) => `${label} : ${String(details[key])}`);
}

/** Erreur de la pièce pour une réponse d'erreur de l'API. */
export function apiError(status: number, rawBody: unknown): LcrsApiError {
	const body = jsonBody(rawBody);
	const error = isRecord(body) && isRecord(body['error']) ? body['error'] : undefined;
	const code = typeof error?.['code'] === 'string' ? error['code'] : undefined;
	const kind = kindOf(code, status);
	const apiMessage =
		typeof error?.['message'] === 'string' && error['message'].trim() !== ''
			? error['message']
			: `Erreur de l'API lcrs.fr (HTTP ${status}).`;
	const lines = [apiMessage];
	if (code !== undefined) {
		lines.push(`Code : ${code}`);
	}
	lines.push(...detailLines(error?.['details'], apiMessage));
	if (kind === 'auth') {
		lines.push(AUTH_HINT);
	} else if (kind === 'rate_limit') {
		lines.push(RATE_LIMIT_HINT);
	} else if (kind === 'temporary') {
		lines.push(TEMPORARY_HINT);
	}
	return new LcrsApiError(lines.join('\n'), status, code, kind, apiMessage, error?.['details']);
}

export interface LcrsRequest {
	auth: unknown;
	method: HttpMethod;
	path: string;
	query?: Record<string, string | number | undefined>;
	body?: unknown;
	headers?: Record<string, string>;
	/** `arraybuffer` : corps binaire (QR code), rendu en `Buffer` ; un corps d'erreur est relu en JSON. */
	responseType?: 'arraybuffer';
}

/** Corps binaire (Buffer, ArrayBuffer) relu en texte ; autre corps inchangé. */
function binaryAsText(body: unknown): unknown {
	if (Buffer.isBuffer(body)) {
		return body.toString('utf8');
	}
	if (body instanceof ArrayBuffer) {
		return Buffer.from(body).toString('utf8');
	}
	return body;
}

export interface LcrsResponse<T> {
	status: number;
	body: T;
	headers: Record<string, string>;
}

/** Appel authentifié de l'API ; une réponse d'erreur lève `LcrsApiError` avec le message de l'API. */
export async function lcrsRequest<T = unknown>(request: LcrsRequest): Promise<LcrsResponse<T>> {
	const queryParams: QueryParams = {};
	for (const [name, value] of Object.entries(request.query ?? {})) {
		if (value !== undefined) {
			queryParams[name] = String(value);
		}
	}
	const httpRequest: HttpRequest = {
		method: request.method,
		url: `${API_BASE}${request.path}`,
		authentication: { type: AuthenticationType.BEARER_TOKEN, token: apiKeyOf(request.auth) },
		headers: {
			Accept: 'application/json',
			...(request.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
			...INTEGRATION_HEADERS,
			...(request.headers ?? {}),
		},
		queryParams,
		body: request.body,
		...(request.responseType !== undefined ? { responseType: request.responseType } : {}),
	};
	try {
		const response = await httpClient.sendRequest<T>(httpRequest);
		const headers: Record<string, string> = {};
		for (const [name, value] of Object.entries(response.headers ?? {})) {
			if (value !== undefined) {
				headers[name.toLowerCase()] = Array.isArray(value) ? String(value[0]) : String(value);
			}
		}
		const body = request.responseType === 'arraybuffer' ? Buffer.from(response.body as ArrayBuffer) : jsonBody(response.body);
		return { status: response.status, body: body as T, headers };
	} catch (error) {
		const response = (error as { response?: { status?: number; body?: unknown } }).response;
		if (typeof response?.status === 'number') {
			throw apiError(response.status, binaryAsText(response.body));
		}
		throw new LcrsApiError(`${NETWORK_MESSAGE}\n${TEMPORARY_HINT}`, undefined, undefined, 'temporary', NETWORK_MESSAGE);
	}
}

/** Connexion qui appelle (`GET /api-keys/current`) : test de la clé et libellé de la connexion. */
export interface CurrentApiKey {
	id?: string;
	scope?: string;
	workspace?: { id?: string; name?: string };
}

export async function getCurrentApiKey(auth: unknown): Promise<CurrentApiKey> {
	return (await lcrsRequest<CurrentApiKey>({ auth, method: HttpMethod.GET, path: '/api-keys/current' })).body;
}
