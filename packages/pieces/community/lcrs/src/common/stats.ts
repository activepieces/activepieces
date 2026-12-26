// Statistiques d'un lien (015, contracts/connectors.md § Actions, research R10, cas partagés
// `shared/link-ref-cases.json` : periods).
//
// - Période : `last_7_days` → `period=7d`, `last_30_days` → `period=30d`, `previous_month` →
//   premier et dernier jour du mois précédent en jours de Paris, `custom` → `from` et `to`
//   (AAAA-MM-JJ ; une date avec heure garde son jour).
// - Appels : total (`/analytics` sans `group_by`), courbe par jour (`group_by=day`, 100 par page,
//   toutes les pages), puis pays, sites référents et appareils (`per_page=5`).
// - Offre sans l'API des statistiques (Free) : `403 plan_feature_unavailable` au premier appel,
//   converti en résultat partiel (clics depuis la création, `plan_notice` = message de l'offre).
//   La période est contrôlée avant l'offre : une période hors de l'historique reste une erreur.
import { HttpMethod, LcrsApiError, lcrsRequest } from './client';
import { text } from './dedupe-key';
import type { ApiLink } from './link-ref';

/** Message de `shared/operations.json` (actions.get_link_stats.custom_period_message), en français. */
export const CUSTOM_PERIOD_MESSAGE = 'Une période personnalisée demande « Du » et « Au » en jours (AAAA-MM-JJ).';
/** Code de refus converti en résultat partiel (actions.get_link_stats.partial_on). */
export const PARTIAL_ON = 'plan_feature_unavailable';

const NAMED: Record<string, string> = { last_7_days: '7d', last_30_days: '30d' };
const DAYS_PER_PAGE = 100;
/** Garde-fou : une année et plus (366 jours au plus entre `from` et `to`). */
const MAX_DAY_PAGES = 5;
const TOP = 5;

const pad = (n: number): string => String(n).padStart(2, '0');

/** Jour calendaire de Paris (AAAA-MM-JJ) d'un instant. */
export function parisDay(date: Date): string {
	return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

/** Jour AAAA-MM-JJ d'une saisie (date seule, ou date et heure) ; `undefined` si illisible. */
export function dayOf(value: unknown): string | undefined {
	const raw = text(value);
	const match = raw === undefined ? null : /^(\d{4}-\d{2}-\d{2})(?:$|[T\s])/.exec(raw);
	return match === null ? undefined : match[1];
}

/** Paramètres de période de `/analytics` ; `null` pour une période personnalisée incomplète. */
export function periodQuery(period: unknown, from: unknown, to: unknown, now: Date = new Date()): Record<string, string> | null {
	const choice = text(period) ?? 'last_30_days';
	if (NAMED[choice] !== undefined) {
		return { period: NAMED[choice] };
	}
	if (choice === 'previous_month') {
		const [year, month] = parisDay(now).split('-').map(Number);
		const y = month === 1 ? year - 1 : year;
		const m = month === 1 ? 12 : month - 1;
		const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
		return { from: `${y}-${pad(m)}-01`, to: `${y}-${pad(m)}-${pad(last)}` };
	}
	if (choice === 'custom') {
		const first = dayOf(from);
		const last = dayOf(to);
		return first === undefined || last === undefined ? null : { from: first, to: last };
	}
	throw new Error(`Période inconnue : « ${choice} ».`);
}

export interface LinkStats {
	total_clicks: number | null;
	click_count_all_time: number | null;
	by_day: Array<{ date: string; clicks: number }>;
	top_countries: Array<{ country: string; clicks: number }>;
	top_referrers: Array<{ referrer: string; clicks: number }>;
	top_devices: Array<{ device: string; clicks: number }>;
	plan_notice: string | null;
}

interface AnalyticsBody {
	clicks?: number;
	data?: Array<{ value?: string | null; clicks?: number }>;
	meta?: { total?: number };
}

function rows<K extends string>(body: AnalyticsBody, key: K): Array<Record<K, string> & { clicks: number }> {
	return (body.data ?? []).map(
		(row) =>
			({
				[key]: key === 'referrer' && (row.value === null || row.value === undefined) ? '(direct)' : String(row.value),
				clicks: Number(row.clicks),
			}) as Record<K, string> & { clicks: number },
	);
}

/** Statistiques de `link` (représentation de l'API) sur la période `period`. */
export async function linkStats(auth: unknown, link: ApiLink, period: Record<string, string>): Promise<LinkStats> {
	const base = { link: String(link.id), ...period };
	const allTime = typeof link.click_count === 'number' ? link.click_count : null;
	const get = async (query: Record<string, string | number>) =>
		(await lcrsRequest<AnalyticsBody>({ auth, method: HttpMethod.GET, path: '/analytics', query })).body;
	let summary: AnalyticsBody;
	try {
		summary = await get(base);
	} catch (error) {
		if (error instanceof LcrsApiError && error.status === 403 && error.code === PARTIAL_ON) {
			return {
				total_clicks: null,
				click_count_all_time: allTime,
				by_day: [],
				top_countries: [],
				top_referrers: [],
				top_devices: [],
				plan_notice: error.apiMessage,
			};
		}
		throw error;
	}
	const byDay: Array<{ date: string; clicks: number }> = [];
	for (let page = 1; page <= MAX_DAY_PAGES; page++) {
		const body = await get({ ...base, group_by: 'day', per_page: DAYS_PER_PAGE, page });
		byDay.push(...rows(body, 'date'));
		if (page * DAYS_PER_PAGE >= (body.meta?.total ?? 0)) {
			break;
		}
	}
	const top = async <K extends string>(groupBy: K) => rows(await get({ ...base, group_by: groupBy, per_page: TOP }), groupBy);
	return {
		total_clicks: typeof summary.clicks === 'number' ? summary.clicks : null,
		click_count_all_time: allTime,
		by_day: byDay,
		top_countries: await top('country'),
		top_referrers: await top('referrer'),
		top_devices: await top('device'),
		plan_notice: null,
	};
}
