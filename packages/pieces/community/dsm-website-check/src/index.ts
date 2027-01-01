import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { dsmWebsiteCheckAuth } from './lib/common/auth';
import { runWebsiteCheck } from './lib/actions/run-website-check';

export const dsmWebsiteCheck = createPiece({
  displayName: 'DSM Website Check',
  description:
    'Run website SEO, AI crawler readiness, German GDPR, BFSG accessibility, and SPF/DKIM/DMARC e-mail security audits powered by Deutsche Stadtmarketing.',
  auth: dsmWebsiteCheckAuth,
  minimumSupportedRelease: '0.88.2',
  logoUrl: 'https://www.deutsche-stadtmarketing.de/logo/dsm-logo-800.png',
  categories: [PieceCategory.MARKETING, PieceCategory.DEVELOPER_TOOLS],
  authors: ['deutschestadtmarketing'],
  actions: [runWebsiteCheck],
  triggers: [],
});
