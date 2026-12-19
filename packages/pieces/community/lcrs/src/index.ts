// Pièce Activepieces de lcrs.fr (015, T028, déclencheurs T045, actions sur un lien existant T061),
// licence MIT. Développée et testée dans
// `integrations/activepieces/`, recopiée dans `packages/pieces/community/lcrs` d'un fork du
// monorepo d'Activepieces par `sync-to-fork.sh` pour la PR (R17).
//
// `logoUrl` : adresse du CDN d'Activepieces, où leur équipe dépose le logo joint à la PR
// (`integrations/shared/brand/logo-512.png`, carré, fond transparent), comme pour toutes les pièces
// de la communauté.
import { createPiece } from '@activepieces/pieces-framework';
import { PieceCategory } from '@activepieces/pieces-framework';
import { createShortLink } from './actions/create-short-link';
import { deleteLink } from './actions/delete-link';
import { findLink } from './actions/find-link';
import { findOrCreateLink } from './actions/find-or-create-link';
import { getLinkStats } from './actions/get-link-stats';
import { getQrCode } from './actions/get-qr-code';
import { updateLink } from './actions/update-link';
import { lcrsAuth } from './common/auth';
import { lcrsTriggers } from './triggers';

export const LOGO_URL = 'https://cdn.activepieces.com/pieces/lcrs.png';

export const lcrs = createPiece({
	displayName: 'lcrs.fr',
	description: 'French short link service: create, find and manage short links with tags, UTM parameters and custom domains, read their stats and QR codes, and start flows on link events.',
	auth: lcrsAuth,
	minimumSupportedRelease: '0.36.1',
	logoUrl: LOGO_URL,
	authors: ['lcrs-fr'],
	categories: [PieceCategory.MARKETING, PieceCategory.PRODUCTIVITY],
	actions: [createShortLink, findLink, findOrCreateLink, updateLink, deleteLink, getLinkStats, getQrCode],
	triggers: lcrsTriggers,
});
