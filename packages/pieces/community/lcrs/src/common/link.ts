// Lien : tags saisis en texte, corps de `POST /links`, sorties à plat (015, contracts/connectors.md,
// `shared/operations.json` : actions.create_short_link, outputs.link ; règles de routage de la 017
// en nombre et en texte JSON).
import { dedupeKey, text, UTM_PARAMS } from './dedupe-key';

/** Saisie refusée avant tout appel (tags mal formés, date illisible, destination vide). */
export class CreateLinkInputError extends Error {}

/** Tags « clé=valeur », un par ligne ; lignes vides ignorées, paire sans valeur non envoyée. */
export function parseTags(value: unknown): Record<string, string> {
	const tags: Record<string, string> = {};
	const raw = text(value);
	if (raw === undefined) {
		return tags;
	}
	raw.split(/\r?\n/).forEach((line, index) => {
		if (line.trim() === '') {
			return;
		}
		const separator = line.indexOf('=');
		const key = separator === -1 ? undefined : text(line.slice(0, separator));
		if (key === undefined) {
			throw new CreateLinkInputError(`Tags, ligne ${index + 1} : « ${line.trim()} » n'est pas une paire clé=valeur.`);
		}
		const tagValue = text(line.slice(separator + 1));
		if (tagValue !== undefined) {
			tags[key] = tagValue;
		}
	});
	return tags;
}

/** Date ISO 8601 ramenée en UTC. */
export function toUtcIso(value: unknown): string | undefined {
	const raw = text(value);
	if (raw === undefined) {
		return undefined;
	}
	const date = new Date(raw);
	if (Number.isNaN(date.getTime())) {
		throw new CreateLinkInputError(`Expire le : « ${raw} » n'est pas une date (ISO 8601 avec fuseau attendue).`);
	}
	return date.toISOString();
}

/** Valeurs de l'action « Create Short Link » (clés de `shared/operations.json`). */
export interface CreateLinkValues {
	destination_url?: unknown;
	slug?: unknown;
	domain?: unknown;
	title?: unknown;
	tags?: unknown;
	utm_source?: unknown;
	utm_medium?: unknown;
	utm_campaign?: unknown;
	utm_term?: unknown;
	utm_content?: unknown;
	expires_at?: unknown;
	delete_on_expiry?: unknown;
	dedupe_key?: unknown;
}

/** Corps de `POST /links` (champs vides jamais envoyés, FR-012) et clé `Idempotency-Key` (R14). */
export function buildCreateLinkRequest(values: CreateLinkValues): { body: Record<string, unknown>; idempotencyKey: string } {
	const destinationUrl = text(values.destination_url);
	if (destinationUrl === undefined) {
		throw new CreateLinkInputError('L\'adresse de destination est obligatoire.');
	}
	const body: Record<string, unknown> = { destination_url: destinationUrl };
	for (const field of ['slug', 'domain', 'title'] as const) {
		const value = text(values[field]);
		if (value !== undefined) {
			body[field] = value;
		}
	}
	const tags = parseTags(values.tags);
	if (Object.keys(tags).length > 0) {
		body['tags'] = tags;
	}
	const utm: Record<string, string> = {};
	for (const param of UTM_PARAMS) {
		const value = text(values[`utm_${param}`]);
		if (value !== undefined) {
			utm[param] = value;
		}
	}
	if (Object.keys(utm).length > 0) {
		body['utm'] = utm;
	}
	const expiresAt = toUtcIso(values.expires_at);
	if (expiresAt !== undefined) {
		body['expires_at'] = expiresAt;
	}
	if (typeof values.delete_on_expiry === 'boolean') {
		body['delete_on_expiry'] = values.delete_on_expiry;
	}
	const idempotencyKey = dedupeKey('activepieces', {
		destination_url: body['destination_url'],
		slug: body['slug'],
		domain: body['domain'],
		title: body['title'],
		tags,
		utm,
		expires_at: body['expires_at'],
		delete_on_expiry: body['delete_on_expiry'],
		dedupe_key: values.dedupe_key,
	});
	return { body, idempotencyKey };
}

export interface FlatLink {
	link_id: string | null;
	short_url: string | null;
	slug: string | null;
	domain: string | null;
	destination_url: string | null;
	title: string | null;
	status: string | null;
	click_count: number | null;
	created_at: string | null;
	updated_at: string | null;
	expires_at: string | null;
	tags_text: string;
	tags: Array<{ key: string; value: string }>;
	routing_rules_count: number;
	routing_rules: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

const str = (value: unknown): string | null => (value === undefined || value === null ? null : String(value));

/** Règles de routage du lien (017), liste vide si le champ est absent (envoi figé avant l'API 1.12.0). */
export function routingRuleList(rules: unknown): unknown[] {
	return Array.isArray(rules) ? rules : [];
}

/** Représentation `Link` de l'API ramenée aux sorties de la pièce (les mêmes que les déclencheurs). */
export function flattenLink(link: unknown): FlatLink {
	const source = isRecord(link) ? link : {};
	const domain = isRecord(source['domain']) ? source['domain']['name'] : source['domain'];
	const tags = (isRecord(source['tags']) ? Object.entries(source['tags']) : []).map(([key, value]) => ({ key, value: String(value) }));
	const rules = routingRuleList(source['routing_rules']);
	return {
		link_id: str(source['id']),
		short_url: str(source['short_url']),
		slug: str(source['slug']),
		domain: str(domain),
		destination_url: str(source['destination_url']),
		title: str(source['title']),
		status: str(source['status']),
		click_count: typeof source['click_count'] === 'number' ? source['click_count'] : null,
		created_at: str(source['created_at']),
		updated_at: str(source['updated_at']),
		expires_at: str(source['expires_at']),
		tags_text: tags.map(({ key, value }) => `${key}=${value}`).join('; '),
		tags,
		routing_rules_count: rules.length,
		routing_rules: JSON.stringify(rules),
	};
}

/** Messages de `shared/operations.json` (actions.update_link, searches.find_link), en français. */
export const UPDATE_MESSAGES = {
	nothingToUpdate: 'Rien à modifier : tous les champs sont vides. Indiquez au moins une valeur à changer.',
	expiryConflict: "Choisissez « Expire le » ou « Retirer l'expiration », pas les deux.",
	tagConflict: 'Le tag {key} est à la fois modifié et retiré : gardez-le dans un seul champ.',
} as const;
export const NO_CRITERIA_MESSAGE = 'Indiquez un lien court, un slug ou une adresse de destination à trouver.';

/** Valeurs de l'action « Update Link » (clés de `shared/operations.json`). */
export interface UpdateLinkValues {
	destination_url?: unknown;
	title?: unknown;
	tags?: unknown;
	remove_tags?: unknown;
	utm_source?: unknown;
	utm_medium?: unknown;
	utm_campaign?: unknown;
	utm_term?: unknown;
	utm_content?: unknown;
	expires_at?: unknown;
	clear_expiry?: unknown;
}

/**
 * Corps de `PATCH /links/{id}` (FR-012) : champ vide jamais envoyé ; tags fusionnés (clé fournie
 * ajoutée ou remplacée), « Remove tags » envoyés à `null` ; « Clear expiry » envoie
 * `expires_at: null`. Rien à modifier, expiration et « Clear expiry » ensemble, tag à la fois
 * modifié et retiré : `CreateLinkInputError` avant tout appel.
 */
export function buildUpdateLinkBody(values: UpdateLinkValues): Record<string, unknown> {
	const body: Record<string, unknown> = {};
	for (const field of ['destination_url', 'title'] as const) {
		const value = text(values[field]);
		if (value !== undefined) {
			body[field] = value;
		}
	}
	const tags: Record<string, string | null> = {};
	for (const [key, value] of Object.entries(parseTags(values.tags))) {
		tags[key.toLowerCase()] = value;
	}
	const removed = Array.isArray(values.remove_tags) ? values.remove_tags.map(String).join('\n') : String(values.remove_tags ?? '');
	for (const part of removed.split(/[,\n]/)) {
		const key = text(part)?.toLowerCase();
		if (key === undefined) {
			continue;
		}
		if (typeof tags[key] === 'string') {
			throw new CreateLinkInputError(UPDATE_MESSAGES.tagConflict.replace('{key}', key));
		}
		tags[key] = null;
	}
	if (Object.keys(tags).length > 0) {
		body['tags'] = tags;
	}
	const utm: Record<string, string> = {};
	for (const param of UTM_PARAMS) {
		const value = text(values[`utm_${param}`]);
		if (value !== undefined) {
			utm[param] = value;
		}
	}
	if (Object.keys(utm).length > 0) {
		body['utm'] = utm;
	}
	const expiresAt = toUtcIso(values.expires_at);
	if (values.clear_expiry === true && expiresAt !== undefined) {
		throw new CreateLinkInputError(UPDATE_MESSAGES.expiryConflict);
	}
	if (values.clear_expiry === true) {
		body['expires_at'] = null;
	} else if (expiresAt !== undefined) {
		body['expires_at'] = expiresAt;
	}
	if (Object.keys(body).length === 0) {
		throw new CreateLinkInputError(UPDATE_MESSAGES.nothingToUpdate);
	}
	return body;
}

/** Critères de « Find Link » (clés de `shared/operations.json`). */
export interface FindLinkValues {
	short_url?: unknown;
	find_slug?: unknown;
	find_destination_url?: unknown;
	ignore_utm?: unknown;
}

/**
 * Paramètres de recherche de `GET /links` : chaque critère rempli (l'API les combine), avec
 * `destination_match=ignore_utm` seulement avec une destination. Aucun critère :
 * `CreateLinkInputError` avant tout appel.
 */
export function findLinkQuery(values: FindLinkValues): Record<string, string> {
	const query: Record<string, string> = {};
	const shortUrl = text(values.short_url);
	const slug = text(values.find_slug);
	const destination = text(values.find_destination_url);
	if (shortUrl !== undefined) {
		query['short_url'] = shortUrl;
	}
	if (slug !== undefined) {
		query['slug'] = slug;
	}
	if (destination !== undefined) {
		query['destination'] = destination;
		if (values.ignore_utm === true) {
			query['destination_match'] = 'ignore_utm';
		}
	}
	if (Object.keys(query).length === 0) {
		throw new CreateLinkInputError(NO_CRITERIA_MESSAGE);
	}
	return query;
}
