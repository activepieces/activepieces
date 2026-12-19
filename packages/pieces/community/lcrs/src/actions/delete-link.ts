// Action « Delete Link » (015, T061, FR-013) : champ « Link » résolu, puis `DELETE /links/{id}`
// (suppression de l'API, statistiques conservées). Sortie : `{ id, deleted: true }`.
import { createAction } from '@activepieces/pieces-framework';
import { lcrsAuth } from '../common/auth';
import { HttpMethod, lcrsRequest } from '../common/client';
import { linkProp } from '../common/link-props';
import { resolveLink } from '../common/link-ref';

export const deleteLink = createAction({
	auth: lcrsAuth,
	name: 'delete_link',
	displayName: 'Delete Link',
	description: 'Deletes a short link.',
	props: { link: linkProp },
	async run(context): Promise<{ id: string; deleted: true }> {
		const link = await resolveLink(context.auth, context.propsValue.link);
		const id = String(link.id);
		await lcrsRequest({ auth: context.auth, method: HttpMethod.DELETE, path: `/links/${encodeURIComponent(id)}` });
		return { id, deleted: true };
	},
});
