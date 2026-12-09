import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { happyScribeAuth } from '../auth';
import { happyScribeApi } from '../common/client';
import { happyScribeProps } from '../common/props';
import { happyScribeRows } from '../common/rows';

export const createOrderAction = createAction({
  auth: happyScribeAuth,
  name: 'create_order',
  displayName: 'Create Order',
  description: 'Order a transcription or subtitles for a media link, by machine or by professionals',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Creates an order to transcribe or subtitle the media at a link. With Confirm Order off (the default) the order is only a quote: it returns the price and stays "incomplete" until Confirm Order runs, so nothing is charged. With Confirm Order on it is submitted and charged as soon as the file is ingested. Service "pro" is human work that costs real money and takes hours or days. Use Get Order to follow it and to get the resulting Transcription ID. Each call creates a new order.',
    idempotent: false,
  },
  props: {
    mediaUrl: Property.ShortText({
      displayName: 'Media URL',
      description:
        'A link HappyScribe can download the audio or video from: a public file link, a YouTube or Vimeo link, or the Media URL from the Upload File step.',
      required: true,
    }),
    language: happyScribeProps.language({
      description: 'The language spoken in the recording. Languages marked "automatic only" cannot be ordered from professionals.',
      required: true,
    }),
    organizationId: happyScribeProps.organization({ description: 'The organization (workspace) that gets the file and pays for the order.' }),
    service: happyScribeProps.service({
      description:
        'Automatic is made by a machine within minutes. Professional is made by people: it costs real money at the human rate and takes from a few hours to several days.',
    }),
    confirm: Property.Checkbox({
      displayName: 'Confirm Order',
      description:
        'Off: the order is only a quote. You get the price, nothing is charged, and the work starts only after a Confirm Order step. On: the order is submitted and charged to the account without any further check.',
      required: false,
      defaultValue: false,
    }),
    name: Property.ShortText({
      displayName: 'Name',
      description: 'The name the file gets in HappyScribe. Leave empty to use the name of the media file.',
      required: false,
    }),
    isSubtitle: Property.Checkbox({
      displayName: 'Make Subtitles',
      description: 'Turn on to get subtitles (short timed lines) instead of a transcript.',
      required: false,
      defaultValue: false,
    }),
    folderId: Property.ShortText({
      displayName: 'Folder ID',
      description: 'The folder to save into. Open the folder in HappyScribe and copy the number at the end of the address. Leave empty for the main folder.',
      required: false,
    }),
    tags: happyScribeProps.tags({ description: 'Tags to put on the transcription, one per line.' }),
    glossaryIds: happyScribeProps.glossaries({ description: 'Glossaries with the names and terms to get right. They must belong to the chosen organization.' }),
    styleGuideId: happyScribeProps.styleGuide({
      description:
        'A style guide with the formatting rules to follow. On a professional order, a guide with verbatim or SDH turned on adds those paid extras to the order.',
    }),
    folder: Property.ShortText({
      displayName: 'Folder Path',
      description: 'Instead of a Folder ID, the path of the folder, for example "Clients/Acme".',
      advanced: true,
      required: false,
    }),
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
    const apiKey = auth.secret_text;
    const name = happyScribeApi.text(propsValue.name);
    const service = happyScribeApi.text(propsValue.service);
    const folderId = happyScribeApi.text(propsValue.folderId);
    const folder = happyScribeApi.text(propsValue.folder);
    const webhookUrl = happyScribeApi.text(propsValue.webhookUrl);
    const tags = happyScribeApi.strings(propsValue.tags);
    const glossaryIds = happyScribeApi.strings(propsValue.glossaryIds).map(happyScribeApi.numericId);
    const styleGuideId = happyScribeApi.numericId(propsValue.styleGuideId);
    const organizationId = await happyScribeApi.organizationId({ apiKey, given: propsValue.organizationId });
    const body = await happyScribeApi.call({
      apiKey,
      method: HttpMethod.POST,
      path: '/orders',
      body: {
        order: {
          url: propsValue.mediaUrl.trim(),
          language: propsValue.language,
          organization_id: organizationId,
          confirm: propsValue.confirm === true,
          ...(service === undefined ? {} : { service }),
          ...(name === undefined ? {} : { name }),
          ...(propsValue.isSubtitle === true ? { is_subtitle: true } : {}),
          ...(folderId === undefined ? {} : { folder_id: folderId }),
          ...(folder === undefined ? {} : { folder }),
          ...(tags.length === 0 ? {} : { tags }),
          ...(propsValue.boost === true ? { boost: true } : {}),
          ...(webhookUrl === undefined ? {} : { webhook_url: webhookUrl }),
          ...(glossaryIds.length === 0 ? {} : { glossary_ids: glossaryIds }),
          ...(styleGuideId === undefined ? {} : { style_guide_id: styleGuideId }),
        },
      },
    });
    return happyScribeRows.order(body);
  },
});
