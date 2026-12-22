import { createAction, Property } from '@activepieces/pieces-framework';
import { brightDataAuth } from '../auth';
import { brightDataScrapers } from '../common/scrapers';
import { scraperRunOutputSchema } from '../output-schemas';

export const getScraperResultsAction = createAction({
  auth: brightDataAuth,
  name: 'get_scraper_results',
  classification: 'READ',
  displayName: 'Get Scraper Results',
  description: 'Get the records of a scraper run that was still running.',
  audience: 'both',
  aiMetadata: {
    description:
      'Checks a run started by Run Scraper and returns its records once status is ready. While status is running, wait a little and call it again with the same snapshot ID. Safe to retry, and reading results is not billed again.',
    idempotent: true,
  },
  outputSchema: scraperRunOutputSchema,
  props: {
    snapshot_id: Property.ShortText({
      displayName: 'Snapshot ID',
      description: 'The Snapshot ID from the Run Scraper step, such as sd_mxx95ufe2m1iiq6c4q.',
      required: true,
    }),
  },
  async run({ auth, propsValue }) {
    const snapshotId = propsValue.snapshot_id.trim();
    if (!snapshotId) {
      throw new Error('The snapshot ID is empty. Map it from a Run Scraper step.');
    }
    return brightDataScrapers.getRun({ apiKey: auth.secret_text, snapshotId });
  },
});
