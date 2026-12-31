import { createAction, Property } from '@activepieces/pieces-framework';
import { chartlyAuth } from '../common/auth';
import { chartImage } from '../common/chart-image';

export const createChartAction = createAction({
  auth: chartlyAuth,
  name: 'create_chart',
  classification: 'WRITE',
  displayName: 'Create Chart',
  description: 'Generates a chart image based on the provided data, configuration, and chart type',
  audience: 'both',
  aiMetadata: { description: 'Renders a Chart.js configuration into a PNG or SVG image via the Chartly API and returns it as a base64 data URL. Build the chart from the simple props (chart type, labels, dataset values, colors, dimensions) or, for full control, pass a complete Chart.js config JSON in the advanced config prop, which overrides the simple settings. Use when an agent needs to produce a chart visualization from numeric data. Each call creates a new cached chart on Chartly, so it is not idempotent.', idempotent: false },
  propertyGroups: [
    { key: 'chart', display: 'section', label: 'Chart', icon: 'sliders', props: ['chart_type', 'chart_title'] },
    { key: 'data', display: 'section', label: 'Data', icon: 'tag', props: ['labels', 'data_values', 'dataset_label', 'background_color'] },
    { key: 'image', display: 'section', label: 'Image', icon: 'file', props: ['format', 'width', 'height', 'background_color_image'] },
  ],
  props: {
    chart_type: Property.StaticDropdown({
      displayName: 'Chart Type',
      required: true,
      options: {
        options: [
          { label: 'Bar Chart', value: 'bar' },
          { label: 'Line Chart', value: 'line' },
          { label: 'Pie Chart', value: 'pie' },
          { label: 'Doughnut Chart', value: 'doughnut' },
          { label: 'Radar Chart', value: 'radar' },
          { label: 'Polar Area Chart', value: 'polarArea' },
          { label: 'Scatter Chart', value: 'scatter' },
          { label: 'Bubble Chart', value: 'bubble' },
        ],
      },
      defaultValue: 'bar',
    }),
    chart_title: Property.ShortText({
      displayName: 'Chart Title',
      description: 'Shown above the chart. Leave empty for no title.',
      placeholder: 'Monthly sales',
      required: false,
    }),
    labels: Property.Array({
      displayName: 'Labels',
      description: 'One label per value. Scatter and bubble charts need numbers here.',
      required: true,
    }),
    dataset_label: Property.ShortText({
      displayName: 'Series Name',
      description: 'Legend text. Pie, doughnut and polar area charts show Labels instead.',
      placeholder: 'Sales',
      required: true,
      defaultValue: 'Data',
    }),
    data_values: Property.Array({
      displayName: 'Data Values',
      description: 'One number per label, in the same order. No thousands commas.',
      required: true,
    }),
    background_color: Property.ShortText({
      displayName: 'Chart Color',
      description: 'One color for all bars, slices or points: a name, hex or rgba code.',
      placeholder: '#36A2EB',
      required: false,
      defaultValue: 'rgba(54, 162, 235, 0.8)',
    }),
    width: Property.Number({
      displayName: 'Width',
      description: 'Pixels, from 1 to 2000.',
      width: 'half',
      required: true,
      defaultValue: 600,
    }),
    height: Property.Number({
      displayName: 'Height',
      description: 'Pixels, from 1 to 2000.',
      width: 'half',
      required: true,
      defaultValue: 400,
    }),
    format: Property.StaticDropdown({
      displayName: 'Format',
      display: 'cards',
      required: true,
      options: {
        options: [
          { label: 'PNG', value: 'png', description: 'Most common', icon: 'file' },
          { label: 'SVG', value: 'svg', description: 'For web pages', icon: 'code' },
        ],
      },
      defaultValue: 'png',
    }),
    background_color_image: Property.ShortText({
      displayName: 'Image Background',
      description: 'A color name, a hex code or "transparent".',
      placeholder: 'white',
      required: false,
      defaultValue: 'white',
    }),
    advanced_config: Property.LongText({
      displayName: 'Chart.js Configuration',
      description: 'JSON that replaces Chart and Data. Fill in the required fields too.',
      advanced: true,
      placeholder: '{"type": "bar", "data": {...}}',
      required: false,
    }),
  },
  async run(context) {
    const {
      chart_type,
      chart_title,
      labels,
      dataset_label,
      data_values,
      background_color,
      width,
      height,
      format,
      background_color_image,
      advanced_config,
    } = context.propsValue;

    let chartConfig: any;

    if (advanced_config) {
      try {
        chartConfig = JSON.parse(advanced_config);
      } catch (error) {
        throw new Error('Invalid JSON in advanced configuration');
      }
    } else {
      chartConfig = {
        type: chart_type,
        data: {
          labels: labels,
          datasets: [{
            label: dataset_label,
            data: data_values,
            backgroundColor: background_color,
          }],
        },
        options: {
          responsive: false,
        },
      };

      if (chart_title) {
        chartConfig.options.plugins = {
          title: {
            display: true,
            text: chart_title,
          },
        };
      }
    }

    const requestBody: any = {
      chart: chartConfig,
      width,
      height,
      format,
    };

    if (background_color_image) {
      requestBody.backgroundColor = background_color_image;
    }

    const response = await fetch('https://api.chartly.dev/v1/chart', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Api-Key': context.auth.secret_text,
      },
      body: JSON.stringify(requestBody),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Chartly API error: ${response.status} ${response.statusText} - ${errorText}`);
    }

    const imageBuffer = await response.arrayBuffer();
    chartImage.assertRendered(imageBuffer);
    const dataUrl = chartImage.toDataUrl({ image: imageBuffer, format });

    return {
      success: true,
      chart_url: dataUrl,
      format,
      width,
      height,
      chart_config: chartConfig,
    };
  },
});
