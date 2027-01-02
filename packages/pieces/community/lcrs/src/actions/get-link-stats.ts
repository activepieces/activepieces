// Action « Get Link Stats » (015, T061, research R10, FR-016) : lien lu (`click_count`), puis
// `/analytics` (`linkStats`). Free : résultat partiel avec `plan_notice` ; période hors de
// l'historique : erreur de l'API ; période personnalisée incomplète : erreur avant `/analytics`.
// « From » et « To » en texte AAAA-MM-JJ (jours de Paris), et non en date et heure : une date
// convertie en UTC changerait de jour.
import { createAction, Property } from '@activepieces/pieces-framework';
import { lcrsAuth } from '../common/auth';
import { CreateLinkInputError } from '../common/link';
import { linkProp } from '../common/link-props';
import { resolveLink } from '../common/link-ref';
import { CUSTOM_PERIOD_MESSAGE, linkStats, periodQuery, type LinkStats } from '../common/stats';

export const getLinkStats = createAction({
	auth: lcrsAuth,
	name: 'get_link_stats',
	displayName: 'Get Link Stats',
	description: 'Returns the clicks of a link over a period.',
	props: {
		link: linkProp,
		period: Property.StaticDropdown({
			displayName: 'Period',
			description: 'Period of the statistics (Paris time).',
			required: false,
			defaultValue: 'last_30_days',
			options: {
				disabled: false,
				options: [
					{ label: 'Last 7 days', value: 'last_7_days' },
					{ label: 'Last 30 days', value: 'last_30_days' },
					{ label: 'Previous month', value: 'previous_month' },
					{ label: 'Custom', value: 'custom' },
				],
			},
		}),
		from: Property.ShortText({
			displayName: 'From',
			description: 'First day of a custom period (YYYY-MM-DD).',
			required: false,
		}),
		to: Property.ShortText({
			displayName: 'To',
			description: 'Last day of a custom period (YYYY-MM-DD).',
			required: false,
		}),
	},
	async run(context): Promise<LinkStats> {
		const { link: ref, period, from, to } = context.propsValue;
		const query = periodQuery(period, from, to);
		if (query === null) {
			throw new CreateLinkInputError(CUSTOM_PERIOD_MESSAGE);
		}
		const link = await resolveLink(context.auth, ref, { fetch: true });
		return linkStats(context.auth, link, query);
	},
});
