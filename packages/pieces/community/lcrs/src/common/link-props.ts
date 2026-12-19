// Champs des actions sur un lien existant et des recherches (015, contracts/connectors.md,
// `shared/operations.json` : fields), libellés et aides anglais repris tels quels.
import { Property } from '@activepieces/pieces-framework';

export const linkProp = Property.ShortText({
	displayName: 'Link',
	description: 'Link ID (lnk_…), short URL or slug. A slug used on several domains is refused: give the short URL or the ID.',
	required: true,
});

/** Critères de recherche de Find Link (et de Find or Create Link). */
export const findProps = {
	short_url: Property.ShortText({
		displayName: 'Short URL',
		description: 'Short link, such as lcrs.fr/promo, with or without its scheme, on lcrs.fr or a custom domain.',
		required: false,
	}),
	find_slug: Property.ShortText({
		displayName: 'Slug to find',
		description: 'Current slug of the link, on any domain of the workspace (case ignored).',
		required: false,
	}),
	find_destination_url: Property.ShortText({
		displayName: 'Destination URL to find',
		description: 'Finds the links redirecting to this address, most recent first.',
		required: false,
	}),
	ignore_utm: Property.Checkbox({
		displayName: 'Ignore UTM parameters',
		description: 'Compares the destinations without their utm_* parameters.',
		required: false,
		defaultValue: false,
	}),
};

/** Paramètre UTM ajouté à la destination. */
export const utmProp = (param: string) =>
	Property.ShortText({
		displayName: `UTM ${param}`,
		description: `Added to the destination as utm_${param}.`,
		required: false,
	});
