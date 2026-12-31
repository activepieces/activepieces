import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { crawlAction } from './lib/actions/crawl';
import { getPhoneTaskResultAction } from './lib/actions/get-phone-task-result';
import { interactAction } from './lib/actions/interact';
import { listPhonesAction } from './lib/actions/list-phones';
import { mapAction } from './lib/actions/map';
import { runPhoneTaskAction } from './lib/actions/run-phone-task';
import { scrapeAction } from './lib/actions/scrape';
import { searchAction } from './lib/actions/search';
import { stopSessionAction } from './lib/actions/stop-session';
import { lusorAuth } from './lib/common/auth';

export const lusor = createPiece({
  displayName: 'Lusor',
  description:
    'Control real iPhone and Android apps and extract mobile app data inside Activepieces flows.',
  auth: lusorAuth,
  minimumSupportedRelease: '0.88.2',
  logoUrl: 'https://lusor.ai/icon.png',
  categories: [
    PieceCategory.ARTIFICIAL_INTELLIGENCE,
    PieceCategory.DEVELOPER_TOOLS,
  ],
  authors: ['jethlo', 'lusor-ai'],
  actions: [
    listPhonesAction,
    runPhoneTaskAction,
    getPhoneTaskResultAction,
    stopSessionAction,
    scrapeAction,
    searchAction,
    crawlAction,
    mapAction,
    interactAction,
  ],
  triggers: [],
});

export {
  crawlAction,
  getPhoneTaskResultAction,
  interactAction,
  listPhonesAction,
  lusorAuth,
  mapAction,
  runPhoneTaskAction,
  scrapeAction,
  searchAction,
  stopSessionAction,
};
export * from './lib/common/client';
