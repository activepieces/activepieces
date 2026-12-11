// Action « Find or Create Link » (015, T061, contracts/connectors.md § Recherches, FR-015) : la
// recherche de Find Link, puis, sans correspondance, la création de Create Short Link (même corps,
// même clé anti-doublon, relecture au rejeu). Sortie : lien trouvé ou créé aplati et `created`.
// Critères de recherche préfixés (« Slug to find », « Destination URL to find ») pour ne pas se
// confondre avec les champs de la création.
import { createAction } from '@activepieces/pieces-framework';
import { lcrsAuth } from '../common/auth';
import { findLinkQuery, flattenLink, type FlatLink } from '../common/link';
import { findProps } from '../common/link-props';
import { searchLinks } from '../common/link-ref';
import { createLink, createLinkProps } from './create-short-link';

export const findOrCreateLink = createAction({
	auth: lcrsAuth,
	name: 'find_or_create_link',
	displayName: 'Find or Create Link',
	description: 'Finds a link and creates it when none matches.',
	props: { ...findProps, ...createLinkProps },
	async run(context): Promise<FlatLink & { created: boolean }> {
		const { links } = await searchLinks(context.auth, findLinkQuery(context.propsValue));
		if (links.length > 0) {
			return { ...flattenLink(links[0]), created: false };
		}
		const { replayed: _replayed, ...link } = await createLink(context.auth, context.propsValue);
		return { ...link, created: true };
	},
});
