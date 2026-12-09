// Action « Find Link » (015, T061, contracts/connectors.md § Recherches, FR-014) : `GET /links` par
// lien court (avec ou sans `https://`, envoyé tel quel), slug ou destination (avec ou sans les
// paramètres UTM), une page d'un lien. Sortie : le lien le plus récent aplati et `matches`
// (`meta.total`) ; aucun résultat : `{ matches: 0 }`, sans erreur (Activepieces n'a pas de
// recherche native : action ordinaire, la branche suivante teste `matches`).
import { createAction } from '@activepieces/pieces-framework';
import { lcrsAuth } from '../common/auth';
import { findLinkQuery, flattenLink, type FlatLink } from '../common/link';
import { findProps } from '../common/link-props';
import { searchLinks } from '../common/link-ref';

export const findLink = createAction({
	auth: lcrsAuth,
	name: 'find_link',
	displayName: 'Find Link',
	description: 'Finds a link by its short URL, its slug or its destination.',
	props: findProps,
	async run(context): Promise<(FlatLink & { matches: number }) | { matches: 0 }> {
		const { links, total } = await searchLinks(context.auth, findLinkQuery(context.propsValue));
		if (links.length === 0) {
			return { matches: 0 };
		}
		return { ...flattenLink(links[0]), matches: total };
	},
});
