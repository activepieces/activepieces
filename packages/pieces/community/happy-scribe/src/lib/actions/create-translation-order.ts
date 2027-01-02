import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { happyScribeAuth } from '../auth';
import { happyScribeApi } from '../common/client';
import { happyScribeProps } from '../common/props';
import { happyScribeRows } from '../common/rows';

export const createTranslationOrderAction = createAction({
  auth: happyScribeAuth,
  name: 'create_translation_order',
  displayName: 'Create Translation Order',
  description: 'Order the translation of a transcription into one or more languages, by machine or by professionals',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Creates an order to translate one finished transcription into one or more languages; each language becomes a new transcription. With Confirm Order off (the default) the order is only a quote: it returns the price and stays "incomplete" until Confirm Order runs, so nothing is charged. With Confirm Order on it is submitted and charged at once. Service "pro" is human translation that costs real money and takes about 3 days. Use Get Order to follow it. Each call creates a new order.',
    idempotent: false,
  },
  props: {
    organizationId: happyScribeProps.organization({ description: 'Only narrows the Transcription list below.' }),
    transcriptionId: happyScribeProps.transcription({
      displayName: 'Source Transcription',
      description: 'The transcription to translate. When it is itself a translation, HappyScribe translates from the original.',
    }),
    targetLanguages: happyScribeProps.targetLanguages({ description: 'The languages to translate into. Each one is priced and delivered separately.' }),
    service: happyScribeProps.service({
      description:
        'Automatic is made by a machine within seconds. Professional is translated by people: it costs real money at the human rate and takes about 3 days.',
    }),
    confirm: Property.Checkbox({
      displayName: 'Confirm Order',
      description:
        'Off: the order is only a quote. You get the price, nothing is charged, and the work starts only after a Confirm Order step. On: the order is submitted and charged to the account without any further check.',
      required: false,
      defaultValue: false,
    }),
    tags: happyScribeProps.tags({ description: 'Tags to put on the order, one per line.' }),
    boost: Property.Checkbox({
      displayName: 'Boost (Rush)',
      description: 'Turn on to have a professional order delivered faster. This raises the price.',
      advanced: true,
      required: false,
      defaultValue: false,
    }),
    webhookUrl: Property.ShortText({
      displayName: 'Status Webhook URL',
      description: 'A web address HappyScribe calls with the order ID and state each time the order changes state, for example the address of a Webhook trigger in another flow.',
      advanced: true,
      required: false,
    }),
  },
  async run({ auth, propsValue }) {
    const targetLanguages = happyScribeApi.strings(propsValue.targetLanguages);
    if (targetLanguages.length === 0) {
      throw new Error('Choose at least one Target Language to translate into.');
    }
    const service = happyScribeApi.text(propsValue.service);
    const webhookUrl = happyScribeApi.text(propsValue.webhookUrl);
    const tags = happyScribeApi.strings(propsValue.tags);
    const body = await happyScribeApi.call({
      apiKey: auth.secret_text,
      method: HttpMethod.POST,
      path: '/orders/translation',
      body: {
        order: {
          source_transcription_id: String(propsValue.transcriptionId).trim(),
          target_languages: targetLanguages,
          confirm: propsValue.confirm === true,
          ...(service === undefined ? {} : { service }),
          ...(propsValue.boost === true ? { boost: true } : {}),
          ...(webhookUrl === undefined ? {} : { webhook_url: webhookUrl }),
          ...(tags.length === 0 ? {} : { tags }),
        },
      },
    });
    return happyScribeRows.order(body);
  },
});
