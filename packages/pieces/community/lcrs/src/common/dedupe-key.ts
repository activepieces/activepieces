// Clé d'idempotence des créations (015, research R14), portage TypeScript de
// `integrations/shared/dedupe-key.mjs` pour Activepieces : mêmes résultats sur tous les cas de
// `shared/dedupe-key-cases.json` (contrôlé par les tests).
//
// - Clé anti-doublon fournie (« Dedupe key », espaces de bord retirés, non vide) :
//   `lcrs-<outil>-<sha256(valeur)>`.
// - Sinon : `lcrs-<outil>-<sha256(forme canonique)>`, la forme canonique étant le JSON des valeurs
//   envoyées dans un ordre fixe : destination_url, slug, domain, title, tags (paires [clé, valeur]
//   triées par clé), utm (source, medium, campaign, term, content), expires_at (ISO 8601 en UTC),
//   delete_on_expiry. Un champ vide n'est ni envoyé ni compté.
import { createHash } from 'crypto';

export const TOOLS = ['zapier', 'make', 'n8n', 'activepieces'] as const;
export type Tool = (typeof TOOLS)[number];

export const UTM_PARAMS = ['source', 'medium', 'campaign', 'term', 'content'] as const;
export type UtmParam = (typeof UTM_PARAMS)[number];

export type TagsInput =
	| Record<string, unknown>
	| Array<{ key?: unknown; value?: unknown } | null | undefined>
	| null
	| undefined;

/** Valeurs de « Create Short Link » prises en compte par la clé. */
export interface DedupeValues {
	destination_url?: unknown;
	slug?: unknown;
	domain?: unknown;
	title?: unknown;
	tags?: TagsInput;
	utm?: Partial<Record<UtmParam, unknown>> | null;
	expires_at?: unknown;
	delete_on_expiry?: unknown;
	dedupe_key?: unknown;
}

const sha256 = (value: string): string => createHash('sha256').update(value, 'utf8').digest('hex');

/** Chaîne sans espaces de bord, `undefined` si vide ou absente. */
export function text(value: unknown): string | undefined {
	if (value === undefined || value === null) {
		return undefined;
	}
	const trimmed = String(value).trim();
	return trimmed === '' ? undefined : trimmed;
}

/**
 * Tags donnés en dictionnaire ({ clé: valeur }) ou en liste ([{ key, value }]) : clés en
 * minuscules (comme l'API les enregistre), paires vides retirées, triées par clé.
 */
export function normalizeTags(tags: TagsInput): Array<[string, string]> {
	if (tags === undefined || tags === null) {
		return [];
	}
	const entries: Array<[unknown, unknown]> = Array.isArray(tags)
		? tags.map((tag): [unknown, unknown] => [tag?.key, tag?.value])
		: Object.entries(tags);
	const pairs = new Map<string, string>();
	for (const [rawKey, rawValue] of entries) {
		const key = text(rawKey)?.toLowerCase();
		const value = text(rawValue);
		if (key !== undefined && value !== undefined) {
			pairs.set(key, value);
		}
	}
	return [...pairs.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
}

/** Date ISO 8601 avec fuseau ramenée en UTC (`2026-12-31T23:00:00.000Z`). */
export function utcDate(value: unknown): string | undefined {
	const raw = text(value);
	if (raw === undefined) {
		return undefined;
	}
	const date = new Date(raw);
	if (Number.isNaN(date.getTime())) {
		throw new Error(`Date invalide : « ${raw} » (ISO 8601 avec fuseau attendue).`);
	}
	return date.toISOString();
}

/** Forme canonique (JSON) des valeurs envoyées par « Create Short Link ». */
export function canonical(values: DedupeValues): string {
	const out: Record<string, unknown> = {};
	for (const field of ['destination_url', 'slug', 'domain', 'title'] as const) {
		const value = text(values[field]);
		if (value !== undefined) {
			out[field] = value;
		}
	}
	const tags = normalizeTags(values.tags);
	if (tags.length > 0) {
		out['tags'] = tags;
	}
	const utm: Record<string, string> = {};
	for (const param of UTM_PARAMS) {
		const value = text(values.utm?.[param]);
		if (value !== undefined) {
			utm[param] = value;
		}
	}
	if (Object.keys(utm).length > 0) {
		out['utm'] = utm;
	}
	const expiresAt = utcDate(values.expires_at);
	if (expiresAt !== undefined) {
		out['expires_at'] = expiresAt;
	}
	if (typeof values.delete_on_expiry === 'boolean') {
		out['delete_on_expiry'] = values.delete_on_expiry;
	}
	return JSON.stringify(out);
}

/** Valeur de l'en-tête `Idempotency-Key` d'une création par l'outil `tool`. */
export function dedupeKey(tool: string, values: DedupeValues): string {
	if (!(TOOLS as readonly string[]).includes(tool)) {
		throw new Error(`Outil inconnu : « ${tool} ».`);
	}
	const explicit = text(values.dedupe_key);
	return `lcrs-${tool}-${sha256(explicit ?? canonical(values))}`;
}
