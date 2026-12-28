import { createAction, Property } from '@activepieces/pieces-framework';
import { chartlyAuth } from '../common/auth';
import { chartImage } from '../common/chart-image';

export const getChartAction = createAction({
  auth: chartlyAuth,
  name: 'get_chart',
  classification: 'READ',
  displayName: 'Get Chart',
  description: 'Gets the image behind a Chartly short link.',
  audience: 'both',
  aiMetadata: { description: 'Fetches a previously created chart from Chartly by its chart ID and returns the cached image as a base64 data URL, auto-detecting PNG vs SVG from the response. Use when an agent already has a chart ID (the last part of a Chartly short link; Create Chart does not return one) and needs to re-fetch the image. Requires a valid chart ID; this is a read-only lookup and is idempotent.', idempotent: true },
  propertyGroups: [
    { key: 'chart', display: 'section', label: 'Chart to get', icon: 'file', props: ['chart_id'] },
  ],
  props: {
    chart_id: Property.ShortText({
      displayName: 'Chart ID',
      description: 'The last part of a Chartly short link, after /v1/chart/.',
      placeholder: 'abc123def456',
      required: true,
    }),
    format: Property.StaticDropdown({
      displayName: 'Expected Format',
      description: 'Sets only the format name in the output, never the image.',
      advanced: true,
      required: false,
      options: {
        options: [
          { label: 'PNG', value: 'png' },
          { label: 'SVG', value: 'svg' },
          { label: 'Auto-detect', value: 'auto' },
        ],
      },
      defaultValue: 'auto',
    }),
  },
  async run(context) {
    const { chart_id, format } = context.propsValue;

    if (!chart_id || chart_id.trim() === '') {
      throw new Error('Chart ID is required');
    }

    const response = await fetch(`https://api.chartly.dev/v1/chart/${chart_id.trim()}`, {
      method: 'GET',
      headers: {
        'X-Api-Key': context.auth.secret_text,
      },
    });

    if (!response.ok) {
      if (response.status === 404) {
        throw new Error(`Chart with ID '${chart_id}' not found. Please verify the chart ID is correct.`);
      } else {
        const errorText = await response.text();
        throw new Error(`Chartly API error: ${response.status} ${response.statusText} - ${errorText}`);
      }
    }

    // Get the content type to determine format
    const contentType = response.headers.get('content-type') || '';
    let detectedFormat = 'png';

    if (contentType.includes('svg')) {
      detectedFormat = 'svg';
    } else if (contentType.includes('png')) {
      detectedFormat = 'png';
    }

    const imageBuffer = await response.arrayBuffer();
    const dataUrl = chartImage.toDataUrl({ image: imageBuffer, format: detectedFormat });

    return {
      success: true,
      chart_id,
      chart_url: dataUrl,
      format: !format || format === 'auto' ? detectedFormat : format,
      content_type: contentType,
      detected_format: detectedFormat,
    };
  },
});
