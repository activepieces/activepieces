import { createAction, Property } from '@activepieces/pieces-framework';
import { brightDataAuth } from '../auth';
import { brightDataProps } from '../common/props';
import { brightDataScrapers } from '../common/scrapers';
import { scraperRunOutputSchema } from '../output-schemas';

export const runScraperAction = createAction({
  auth: brightDataAuth,
  name: 'run_scraper',
  classification: 'WRITE',
  displayName: 'Run Scraper',
  description: 'Get structured data from Amazon, LinkedIn, Instagram, TikTok and 1,200+ other sites.',
  audience: 'both',
  aiMetadata: {
    description:
      'Runs a ready-made Bright Data scraper and returns structured JSON records, such as products, profiles, posts, jobs or reviews. Call Find Scrapers first for the scraper ID, method and input fields. If status is running when the wait ends, read the same run with Get Scraper Results instead of running it again: every call starts a new run and each record returned is billed.',
    idempotent: false,
  },
  outputSchema: scraperRunOutputSchema,
  props: {
    scraper: brightDataProps.scraper,
    method: brightDataProps.method,
    inputs: brightDataProps.inputs,
    limit_per_input: Property.Number({
      displayName: 'Max Records per Input',
      description: 'Used by Discover methods only. Each record is billed.',
      required: false,
      defaultValue: 10,
      min: 1,
    }),
    wait_seconds: Property.Number({
      displayName: 'Wait for Results (Seconds)',
      description: 'Up to 540. Use 0 to read the results later with Get Scraper Results.',
      required: false,
      defaultValue: 120,
      min: 0,
      max: 540,
      advanced: true,
    }),
  },
  async run({ auth, propsValue }) {
    const apiKey = auth.secret_text;
    const snapshotId = await brightDataScrapers.startRun({
      apiKey,
      scraperId: propsValue.scraper,
      method: propsValue.method,
      inputs: brightDataProps.toInputs(propsValue.inputs),
      limitPerInput: Math.max(1, Math.floor(propsValue.limit_per_input ?? 10)),
    });
    return brightDataScrapers.waitForRun({ apiKey, snapshotId, waitSeconds: Math.min(propsValue.wait_seconds ?? 120, 540) });
  },
});
