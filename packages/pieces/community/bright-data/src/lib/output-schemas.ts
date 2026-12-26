import { OutputSchema } from '@activepieces/pieces-framework';

export const searchWebOutputSchema: OutputSchema = {
  itemLabel: '{title}',
  fields: [
    {
      key: 'results',
      label: 'Results',
      value: '',
      labelKey: 'title',
      listItems: [
        { key: 'position', label: 'Position', format: 'number' },
        { key: 'title', label: 'Title' },
        { key: 'url', label: 'URL', format: 'url' },
        { key: 'description', label: 'Description' },
        { key: 'source', label: 'Source' },
        { key: 'is_direct_url', label: 'Is Direct URL', format: 'boolean', description: 'False when Google only gave a redirect link, which opens in a browser but cannot be read by Read Web Page.' },
        { key: 'engine', label: 'Search Engine' },
      ],
    },
  ],
};

export const readWebPageOutputSchema: OutputSchema = {
  fields: [
    { key: 'url', label: 'URL', format: 'url' },
    { key: 'format', label: 'Format' },
    { key: 'content', label: 'Content' },
    { key: 'screenshot_url', label: 'Screenshot', format: 'image' },
  ],
};

export const findScrapersOutputSchema: OutputSchema = {
  itemLabel: '{scraper_name}: {method}',
  fields: [
    {
      key: 'scrapers',
      label: 'Scrapers',
      value: '',
      labelKey: 'scraper_name',
      listItems: [
        { key: 'scraper_id', label: 'Scraper ID', description: 'Pass as scraper to Run Scraper.' },
        { key: 'scraper_name', label: 'Scraper Name' },
        { key: 'domain', label: 'Site' },
        { key: 'method', label: 'Method', description: 'Pass as method to Run Scraper.' },
        { key: 'required_fields', label: 'Required Input Fields' },
        { key: 'optional_fields', label: 'Optional Input Fields' },
        { key: 'example_inputs', label: 'Example Inputs', description: 'JSON to adapt and pass as inputs to Run Scraper.' },
      ],
    },
  ],
};

export const scraperRunOutputSchema: OutputSchema = {
  fields: [
    { key: 'snapshot_id', label: 'Snapshot ID', description: 'Pass to Get Scraper Results while status is running.' },
    { key: 'status', label: 'Status', description: 'ready or running' },
    { key: 'record_count', label: 'Record Count', format: 'number' },
    { key: 'error_count', label: 'Error Count', format: 'number' },
    { key: 'records', label: 'Records' },
    {
      key: 'errors',
      label: 'Errors',
      labelKey: 'error',
      listItems: [
        { key: 'error', label: 'Error' },
        { key: 'error_code', label: 'Error Code' },
        { key: 'input', label: 'Input' },
      ],
    },
  ],
};
