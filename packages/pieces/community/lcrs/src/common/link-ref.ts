// Champ « Link » des actions sur un lien existant (015, contracts/connectors.md § Actions, règles
// communes, cas partagés `shared/link-ref-cases.json`) : identifiant `lnk_…`, lien court (avec ou
// sans `https://`, l'API le lit comme `https://…`) ou slug. Messages en français, comme ceux de
// l'API (`shared/operations.json` : rules.link_ref).
//
// - Identifiant : utilisé tel quel (relu par `GET /links/{id}` quand l'action a besoin du lien).
// - Lien court ou slug : `GET /links?short_url=…` ou `?slug=…`, une page d'un lien ; `meta.total`
//   dit le nombre de correspondances. Aucune : « lien introuvable ». Un slug présent sur plusieurs
//   domaines du workspace : erreur qui demande le lien court ou l'identifiant, jamais le plus récent.
import { HttpMethod, lcrsRequest } from './client';
import { text } from './dedupe-key';

export const LINK_REF_MESSAGES = {
	invalid: "Lien : donnez l'identifiant du lien (lnk_…), son lien court ou son slug.",
	notFound: 'Lien introuvable : aucun lien de ce workspace ne correspond à {ref}.',
	ambiguous: "Le slug {ref} existe sur {count} domaines de ce workspace : donnez plutôt le lien court ou l'identifiant du lien.",
} as const;

/** Saisie refusée ou lien introuvable, avant toute modification. */
export class LinkInputError extends Error {}

export type LinkRef = { kind: 'id' | 'short_url' | 'slug'; value: string } | { kind: 'invalid' };

const ID = /^lnk_[1-9A-HJ-NP-Za-km-z]+$/;
const SLUG = /^[A-Za-z0-9_-]{3,64}$/;

/** Forme du champ « Link ». */
export function parseLinkRef(ref: unknown): LinkRef {
	const value = text(ref);
	if (value === undefined) {
		return { kind: 'invalid' };
	}
	if (ID.test(value)) {
		return { kind: 'id', value };
	}
	if (SLUG.test(value)) {
		return { kind: 'slug', value };
	}
	if (/[./]/.test(value) && !/\s/.test(value)) {
		return { kind: 'short_url', value };
	}
	return { kind: 'invalid' };
}

/** Message avec `{ref}`, `{count}`… remplacés. */
export function fill(message: string, values: Record<string, string | number>): string {
	return message.replace(/\{(\w+)\}/g, (_, name: string) => String(values[name]));
}

export type ApiLink = Record<string, unknown> & { id?: string; slug?: string; short_url?: string; click_count?: number };

interface LinkPage {
	data?: ApiLink[];
	meta?: { total?: number };
}

/** Première page d'une recherche de liens (`per_page` liens) et nombre de correspondances. */
export async function searchLinks(auth: unknown, query: Record<string, string>, perPage = 1): Promise<{ links: ApiLink[]; total: number }> {
	const { body } = await lcrsRequest<LinkPage>({ auth, method: HttpMethod.GET, path: '/links', query: { ...query, per_page: perPage } });
	const links = body.data ?? [];
	return { links, total: typeof body.meta?.total === 'number' ? body.meta.total : links.length };
}

/**
 * Lien désigné par le champ « Link ». Sans `fetch`, un identifiant n'est pas relu : `{ id }` seul ;
 * les autres formes rendent la représentation complète du lien trouvé.
 */
export async function resolveLink(auth: unknown, ref: unknown, { fetch = false } = {}): Promise<ApiLink> {
	const parsed = parseLinkRef(ref);
	if (parsed.kind === 'invalid') {
		throw new LinkInputError(LINK_REF_MESSAGES.invalid);
	}
	if (parsed.kind === 'id') {
		if (!fetch) {
			return { id: parsed.value };
		}
		return (await lcrsRequest<ApiLink>({ auth, method: HttpMethod.GET, path: `/links/${encodeURIComponent(parsed.value)}` })).body;
	}
	const { links, total } = await searchLinks(auth, { [parsed.kind]: parsed.value });
	if (total === 0 || links.length === 0) {
		throw new LinkInputError(fill(LINK_REF_MESSAGES.notFound, { ref: parsed.value }));
	}
	if (total > 1) {
		throw new LinkInputError(fill(LINK_REF_MESSAGES.ambiguous, { ref: parsed.value, count: total }));
	}
	return links[0];
}
