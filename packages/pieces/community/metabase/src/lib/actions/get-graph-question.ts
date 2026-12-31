import {
  createAction,
  MarkdownVariant,
  Property,
} from '@activepieces/pieces-framework';
import { metabaseAuth } from '../..';
import jwt from 'jsonwebtoken';
import { chromium } from 'playwright';

export const getGraphQuestion = createAction({
  name: 'getGraphQuestion',
  classification: 'READ',
  auth: metabaseAuth,
  requireAuth: true,
  displayName: 'Get Question Graph',
  description: "Render a question's chart and save it as a PNG file.",
  audience: 'both',
  aiMetadata: {
    description:
      "Renders the chart/graph of a Metabase question (by ID) via a signed embed URL in a headless browser and saves a high-resolution PNG screenshot. Use when an agent needs the rendered visualization of a report rather than its data rows. Requires the connection's embedding key to be set and the question to be published for embedding; the question must already exist. Read-only and idempotent — it does not modify Metabase.",
    idempotent: true,
  },
  props: {
    graphInfo: Property.MarkDown({
      value:
        "Needs the connection's embedding key, and the question must be published for embedding.",
      variant: MarkdownVariant.WARNING,
    }),
    questionId: Property.ShortText({
      displayName: 'Question ID',
      description: "The number after /question/ in the question's URL.",
      placeholder: '42',
      required: true,
    }),
    parameters: Property.Object({
      displayName: 'Filter Values',
      description:
        'Values keyed by filter slug. Each must be Editable or Locked in the embed.',
      required: false,
    }),
    graphName: Property.ShortText({
      displayName: 'File Name',
      description: 'Without .png. Empty: metabase_question_<id>.',
      placeholder: 'sales-report',
      required: false,
      width: 'half',
    }),
    waitTime: Property.Number({
      displayName: 'Wait Time',
      description: 'Seconds to let the chart render.',
      required: true,
      defaultValue: 5,
      display: 'stepper',
      min: 1,
      max: 60,
      step: 1,
      width: 'half',
    }),
  },
  propertyGroups: [
    {
      key: 'question',
      display: 'section',
      label: 'Question',
      icon: 'file',
      props: ['graphInfo', 'questionId'],
    },
    {
      key: 'filters',
      display: 'section',
      label: 'Filters',
      icon: 'filter',
      props: ['parameters'],
    },
    {
      key: 'output',
      display: 'section',
      label: 'Output',
      icon: 'sliders',
      props: ['graphName', 'waitTime'],
    },
  ],
  async run({ auth, propsValue, files }) {
    if ('embeddingKey' in auth.props && !auth.props.embeddingKey)
      return 'An embedding key is needed.';

    if (propsValue.waitTime <= 0)
      return 'The wait time needs to be superior to 0';

    const questionId = propsValue.questionId.split('-')[0];
    const numericQuestionId = parseInt(questionId);

    const payload = {
      resource: { question: numericQuestionId },
      params: propsValue.parameters,
      exp: Math.round(Date.now() / 1000) + 10 * 60,
    };

    // @ts-expect-error we expect an embedding key if the user can use this action.
    const token = jwt.sign(payload, auth.props.embeddingKey);
    const graphName = propsValue.graphName
      ? propsValue.graphName + '.png'
      : `metabase_question_${questionId}.png`;

    const iframeUrl =
      auth.props.baseUrl.replace(/\/+$/, '') +
      '/embed/question/' +
      token +
      '#bordered=true&titled=true';

    const browser = await chromium.launch({
      headless: true,
      chromiumSandbox: false,
      executablePath: '/usr/bin/chromium',
    });

    try {
      const context = await browser.newContext({
        viewport: {
          width: 1600,
          height: 1200,
        },
        deviceScaleFactor: 2,
      });

      const page = await context.newPage();

      const response = await page.goto(iframeUrl, {
        waitUntil: 'networkidle',
        timeout: 30000,
      });

      if (!response || !response.ok()) {
        throw new Error(
          `Page load failed with status: ${response ? response.status() : 400}`
        );
      }

      await page.waitForTimeout(propsValue.waitTime * 1000);

      const mainElement = await page.$('main');
      let screenshotBuffer;
      if (mainElement) {
        screenshotBuffer = await mainElement.screenshot({
          path: graphName,
          type: 'png',
        });
      } else {
        screenshotBuffer = await page.screenshot({
          path: graphName,
          type: 'png',
          clip: {
            x: 0,
            y: 0,
            width: 1600,
            height: 1120,
          },
        });
      }

      const fileUrl = await files.write({
        fileName: graphName,
        data: screenshotBuffer,
      });

      return {
        file: {
          filename: graphName,
          base64Content: screenshotBuffer.toString('base64'),
          download: fileUrl,
        },
        iframeUrl,
      };
    } catch (error) {
      console.error(
        'Please verify that either your embedding key and question id are valid or that the question is embedded and published.'
      );
      console.error('Error capturing Metabase chart:', error);
      throw error;
    } finally {
      await browser.close();
    }
  },
});
