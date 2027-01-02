// Action « Update Link » (015, T061, contracts/connectors.md § Actions, FR-012) : champ « Link »
// résolu (identifiant tel quel ; lien court ou slug cherché d'abord), puis `PATCH /links/{id}` avec
// `buildUpdateLinkBody` (champ vide ignoré, tags fusionnés, « Remove tags » à `null`, « Clear
// expiry » = `expires_at: null`). Saisie refusée : erreur avant tout appel.
import { createAction, Property } from '@activepieces/pieces-framework';
import { lcrsAuth } from '../common/auth';
import { HttpMethod, lcrsRequest } from '../common/client';
import { buildUpdateLinkBody, flattenLink, type FlatLink } from '../common/link';
import { linkProp, utmProp } from '../common/link-props';
import { resolveLink } from '../common/link-ref';

export const updateLink = createAction({
	auth: lcrsAuth,
	name: 'update_link',
	displayName: 'Update Link',
	description: 'Updates the destination, title, tags, UTM parameters or expiry of a link.',
	props: {
		link: linkProp,
		destination_url: Property.ShortText({
			displayName: 'Destination URL',
			description: 'Full http or https address the short link redirects to.',
			required: false,
		}),
		title: Property.ShortText({
			displayName: 'Title',
			description: 'Title shown in lcrs.fr (100 characters at most).',
			required: false,
		}),
		tags: Property.LongText({
			displayName: 'Tags',
			description: 'Tags to add or replace, one key=value per line; the other tags of the link stay. Keys: lowercase letters, digits, - and _.',
			required: false,
		}),
		remove_tags: Property.LongText({
			displayName: 'Remove tags',
			description: 'Keys of the tags to remove from the link (one per line or separated by commas); the other tags stay.',
			required: false,
		}),
		utm_source: utmProp('source'),
		utm_medium: utmProp('medium'),
		utm_campaign: utmProp('campaign'),
		utm_term: utmProp('term'),
		utm_content: utmProp('content'),
		expires_at: Property.DateTime({
			displayName: 'Expires at',
			description: 'Date and time with a time zone (ISO 8601), converted to UTC.',
			required: false,
		}),
		clear_expiry: Property.Checkbox({
			displayName: 'Clear expiry',
			description: 'Removes the expiry date of the link.',
			required: false,
			defaultValue: false,
		}),
	},
	async run(context): Promise<FlatLink> {
		const body = buildUpdateLinkBody(context.propsValue);
		const link = await resolveLink(context.auth, context.propsValue.link);
		const updated = await lcrsRequest({
			auth: context.auth,
			method: HttpMethod.PATCH,
			path: `/links/${encodeURIComponent(String(link.id))}`,
			body,
		});
		return flattenLink(updated.body);
	},
});
