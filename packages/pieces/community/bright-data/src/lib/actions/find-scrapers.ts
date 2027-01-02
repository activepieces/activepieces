import { createAction, Property } from '@activepieces/pieces-framework';
import { brightDataAuth } from '../auth';
import { brightDataScrapers, InputField } from '../common/scrapers';
import { findScrapersOutputSchema } from '../output-schemas';

export const findScrapersAction = createAction({
  auth: brightDataAuth,
  name: 'find_scrapers',
  classification: 'SEARCH',
  displayName: 'Find Scrapers',
  description: 'Find ready-made scrapers for a site and the inputs they need.',
  audience: 'ai',
  aiMetadata: {
    description:
      'Finds ready-made scrapers that return structured JSON from 1,200+ sites such as Amazon, LinkedIn, Instagram, TikTok, YouTube and Google Maps. Returns one row per scraper method with its scraper ID, input fields and an example. Call it before Run Scraper, then pass scraper_id as scraper, method as method, and inputs shaped like example_inputs. If nothing matches, use Read Web Page. Free and safe to retry.',
    idempotent: true,
  },
  outputSchema: findScrapersOutputSchema,
  props: {
    query: Property.ShortText({
      displayName: 'Query',
      description: 'The site and the kind of data, such as "amazon reviews", "linkedin.com jobs", or a URL from the site.',
      required: true,
    }),
    max_scrapers: Property.Number({
      displayName: 'Max Scrapers',
      description: 'The most scrapers to return, from 1 to 10. Each one can have several methods.',
      required: false,
      defaultValue: 5,
      min: 1,
      max: 10,
    }),
  },
  async run({ auth, propsValue }) {
    const limit = Math.min(Math.max(propsValue.max_scrapers ?? 5, 1), 10);
    const scrapers = await brightDataScrapers.findScrapers({ query: propsValue.query, limit });
    const rows = await Promise.all(
      scrapers.map(async (scraper) => {
        const methods = await brightDataScrapers.getMethods({ apiKey: auth.secret_text, scraperId: scraper.dataset_id });
        return Object.entries(methods).map(([method, { input_schema, sample_input }]) => ({
          scraper_id: scraper.dataset_id,
          scraper_name: scraper.name,
          domain: scraper.domain,
          method,
          required_fields: namesOf({ fields: input_schema, required: true }),
          optional_fields: namesOf({ fields: input_schema, required: false }),
          example_inputs: sample_input.length > 0 ? JSON.stringify({ records: sample_input.slice(0, 1) }) : null,
        }));
      })
    );
    return rows.flat();
  },
});

function namesOf({ fields, required }: { fields: InputField[]; required: boolean }): string {
  return fields
    .filter((field) => field.required === required)
    .map(({ name, type }) => `${name} (${type})`)
    .join(', ');
}
