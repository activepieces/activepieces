// Action « Get QR Code » (015, T061, research R11, FR-017) : lien lu (slug, lien court), puis
// `GET /links/{id}/qr-code` en binaire (taille envoyée en PNG seulement : l'API refuse `size` avec
// SVG) ; image déposée par `context.files.write` sous `qr-<slug>.<png|svg>`. Sortie : `file`
// (adresse du fichier d'Activepieces), `short_url`, `style` (en-tête `X-Qr-Style` : `standard`
// quand l'offre ne comprend pas le style à la marque).
import { createAction, Property } from '@activepieces/pieces-framework';
import { lcrsAuth } from '../common/auth';
import { headerValue, HttpMethod, lcrsRequest } from '../common/client';
import { linkProp } from '../common/link-props';
import { resolveLink } from '../common/link-ref';

/** Paramètres de `GET /links/{id}/qr-code`. */
export function qrQuery(format: unknown, size: unknown, style: unknown): Record<string, string | number> {
	const chosen = format === 'svg' ? 'svg' : 'png';
	const query: Record<string, string | number> = { format: chosen, style: style === 'brand' ? 'brand' : 'standard' };
	if (chosen === 'png' && Number(size) > 0) {
		query['size'] = Number(size);
	}
	return query;
}

export const getQrCode = createAction({
	auth: lcrsAuth,
	name: 'get_qr_code',
	displayName: 'Get QR Code',
	description: 'Returns the QR code image of a short link.',
	props: {
		link: linkProp,
		format: Property.StaticDropdown({
			displayName: 'Format',
			description: 'Image format of the QR code.',
			required: false,
			defaultValue: 'png',
			options: {
				disabled: false,
				options: [
					{ label: 'PNG', value: 'png' },
					{ label: 'SVG', value: 'svg' },
				],
			},
		}),
		size: Property.StaticDropdown<number, false>({
			displayName: 'Size',
			description:
				'Width of the PNG image in pixels: 256, 512, 1024 or 2048. Left empty, 512 (or the smallest size that keeps the code readable). Not used for SVG.',
			required: false,
			options: {
				disabled: false,
				options: [256, 512, 1024, 2048].map((value) => ({ label: `${value} px`, value })),
			},
		}),
		style: Property.StaticDropdown({
			displayName: 'Style',
			description: 'Brand: colours and logo of the workspace (paid plans); standard otherwise.',
			required: false,
			defaultValue: 'standard',
			options: {
				disabled: false,
				options: [
					{ label: 'Standard', value: 'standard' },
					{ label: 'Brand', value: 'brand' },
				],
			},
		}),
	},
	async run(context): Promise<{ file: string; short_url: string | null; style: string }> {
		const { link: ref, format, size, style } = context.propsValue;
		const link = await resolveLink(context.auth, ref, { fetch: true });
		const query = qrQuery(format, size, style);
		const image = await lcrsRequest<Buffer>({
			auth: context.auth,
			method: HttpMethod.GET,
			path: `/links/${encodeURIComponent(String(link.id))}/qr-code`,
			query,
			responseType: 'arraybuffer',
		});
		const file = await context.files.write({ fileName: `qr-${String(link.slug)}.${String(query['format'])}`, data: image.body });
		return {
			file,
			short_url: typeof link.short_url === 'string' ? link.short_url : null,
			style: headerValue(image.headers, 'X-Qr-Style') ?? String(query['style']),
		};
	},
});
