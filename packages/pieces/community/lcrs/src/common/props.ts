// Champs partagés de la pièce : domaine en liste dynamique (`GET /domains`, domaines actifs
// seulement, contracts/connectors.md, `shared/operations.json` : fields.domain).
import { Property } from '@activepieces/pieces-framework';
import { lcrsAuth } from './auth';
import { HttpMethod, lcrsRequest } from './client';

const PER_PAGE = 100;
/** Garde-fou : 50 pages de 100 domaines. */
const MAX_PAGES = 50;

interface DomainPage {
	data?: Array<{ id?: string; name?: string; status?: string }>;
	meta?: { total?: number };
}

/** Domaines actifs du workspace de la clé, dans l'ordre de l'API. */
export async function listActiveDomains(auth: unknown): Promise<Array<{ label: string; value: string }>> {
	const options: Array<{ label: string; value: string }> = [];
	for (let page = 1; page <= MAX_PAGES; page++) {
		const { body } = await lcrsRequest<DomainPage>({
			auth,
			method: HttpMethod.GET,
			path: '/domains',
			query: { page, per_page: PER_PAGE },
		});
		const data = body.data ?? [];
		for (const domain of data) {
			if (domain.status === 'active' && domain.id !== undefined && domain.name !== undefined) {
				options.push({ label: domain.name, value: domain.id });
			}
		}
		if (data.length < PER_PAGE || page * PER_PAGE >= (body.meta?.total ?? 0)) {
			break;
		}
	}
	return options;
}

export const domainDropdown = Property.Dropdown<string, false, typeof lcrsAuth>({
	auth: lcrsAuth,
	displayName: 'Domain',
	description: 'Active domain of the workspace. Left empty, the default domain of the workspace is used.',
	required: false,
	refreshers: [],
	options: async ({ auth }) => {
		if (auth === undefined || auth === null) {
			return { disabled: true, options: [], placeholder: 'Connect lcrs.fr first.' };
		}
		try {
			return { disabled: false, options: await listActiveDomains(auth) };
		} catch (error) {
			return { disabled: true, options: [], placeholder: error instanceof Error ? error.message : String(error) };
		}
	},
});
