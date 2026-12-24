import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { joggAiAuth } from '../../..';
import { joggAiClient } from '../../common/client';
import { joggAiOutputSchemas } from '../../common/output-schemas';

export const aiCreateTemplateVideo = createAction({
  auth: joggAiAuth,
  name: 'ai_create_template_video',
  displayName: 'Create Template Video',
  description: 'Starts rendering a video from one of your templates.',
  audience: 'ai',
  classification: 'WRITE',
  outputSchema: joggAiOutputSchemas.aiCreateVideo,
  aiMetadata: {
    description:
      'Starts rendering a video from a custom JoggAI template and returns its video_id. Get the template_id from List Templates and the variable names and types from Get Template, then pass variables as a list of {type, name, content or url}: text and script variables take content, image and video variables take a public https url (images up to 10 MB). Pass [] when the template has no variables. Avatar type custom also takes ids from List Photo Avatars. Avatar and voice are optional overrides. Rendering is async and spends credits: poll Get Template Video. Not idempotent: every call queues and bills a new video.',
    idempotent: false,
  },
  props: {
    template_id: Property.ShortText({
      displayName: 'Template ID',
      description: 'Numeric template_id from List Templates.',
      required: true,
    }),
    voice_language: Property.ShortText({
      displayName: 'Voice Language',
      description: 'Language of the speech, e.g. english.',
      required: true,
    }),
    variables: Property.Json({
      displayName: 'Variables',
      description:
        'List of {type, name, content or url}. Use [] when there are none.',
      required: true,
    }),
    voice_id: Property.ShortText({
      displayName: 'Voice ID',
      description: 'Optional voice_id from List Voices.',
      required: false,
    }),
    avatar_id: Property.ShortText({
      displayName: 'Avatar ID',
      description: 'Numeric avatar id from one of the List Avatars actions.',
      required: false,
    }),
    avatar_type: Property.StaticDropdown({
      displayName: 'Avatar Type',
      description: 'Only used with Avatar ID. Defaults to public.',
      required: false,
      options: {
        options: [
          { label: 'Public (JoggAI library)', value: 'public' },
          { label: 'Custom (your avatar)', value: 'custom' },
        ],
      },
    }),
    captions: Property.StaticDropdown({
      displayName: 'Captions',
      description: 'Show subtitles. Off when left empty.',
      required: false,
      options: { options: [{ label: 'Yes', value: 'yes' }, { label: 'No', value: 'no' }] },
    }),
    video_name: Property.ShortText({
      displayName: 'Video Name',
      required: false,
    }),
  },
  async run(context) {
    const { template_id, voice_language, variables, voice_id, avatar_id, avatar_type, captions, video_name } =
      context.propsValue;
    const voiceLanguage = joggAiClient.requiredText({ value: voice_language, label: 'Voice Language' });
    const captionsEnabled = joggAiClient.toYesNo({ value: captions, label: 'Captions' });
    const video_id = await joggAiClient.requestId({
      key: 'video_id',
      apiKey: context.auth.secret_text,
      method: HttpMethod.POST,
      path: '/v2/create_video_with_template',
      op: 'create template video',
      body: {
        template_id: joggAiClient.toIntegerId({ value: template_id, label: 'Template ID' }),
        voice_language: voiceLanguage,
        variables: parseVariables({ value: variables }),
        ...(voice_id?.trim() ? { voice_id: voice_id.trim() } : {}),
        ...(avatar_id?.trim()
          ? {
              avatar_id: joggAiClient.toIntegerId({ value: avatar_id, label: 'Avatar ID' }),
              avatar_type: joggAiClient.toAvatarType(avatar_type),
            }
          : {}),
        ...(captionsEnabled === undefined ? {} : { captions_enabled: captionsEnabled }),
        ...(video_name?.trim() ? { video_name: video_name.trim() } : {}),
      },
    });
    return { video_id };
  },
});

function parseVariables({ value }: { value: unknown }): TemplateVariable[] {
  const parsed = typeof value === 'string' ? safeParse({ text: value }) : value;
  const list = Array.isArray(parsed) ? parsed : joggAiClient.isRecord(parsed) ? [parsed] : null;
  if (!list) {
    throw new Error('Variables must be a list of {type, name, content or url}.');
  }
  if (!Array.isArray(parsed) && Object.keys(list[0]).length === 0) {
    return [];
  }
  return list.map((item, index) => {
    if (!joggAiClient.isRecord(item)) {
      throw new Error(`Variable ${index + 1} must be an object with type and name.`);
    }
    const type = item['type'];
    const name = item['name'];
    if (typeof type !== 'string' || !VARIABLE_TYPES.includes(type)) {
      throw new Error(`Variable ${index + 1} type must be one of ${VARIABLE_TYPES.join(', ')}.`);
    }
    if (typeof name !== 'string' || !name.trim()) {
      throw new Error(`Variable ${index + 1} needs a name.`);
    }
    const isText = type === 'text' || type === 'script';
    const key = isText ? 'content' : 'url';
    const nested = joggAiClient.isRecord(item['properties']) ? item['properties'] : {};
    const assetId = [item['asset_id'], nested['asset_id']].find((given) => /^\d+$/.test(String(given ?? '').trim()));
    const text = variableText({ given: item[key], isText, name }) || variableText({ given: nested[key], isText, name });
    if (!isText && !text && assetId !== undefined) {
      return { type, name, properties: { asset_id: joggAiClient.toIntegerId({ value: String(assetId), label: `Variable "${name}" asset_id` }) } };
    }
    if (!text) {
      throw new Error(`Variable "${name}" needs ${isText ? 'content' : 'a url'}.`);
    }
    return { type, name, properties: isText ? { content: text } : { url: text.trim() } };
  });
}

function variableText({ given, isText, name }: { given: unknown; isText: boolean; name: string }): string {
  if (typeof given === 'string') {
    return given.trim() ? given : '';
  }
  if (isText && typeof given === 'number' && Number.isInteger(given) && !Number.isSafeInteger(given)) {
    throw new Error(`Variable "${name}" is a number too long to keep exactly. Send it as text.`);
  }
  return isText && (typeof given === 'number' || typeof given === 'boolean') ? String(given) : '';
}

function safeParse({ text }: { text: string }): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new Error('Variables must be valid JSON.');
  }
}

const VARIABLE_TYPES = ['text', 'image', 'video', 'script'];

type TemplateVariable = {
  type: string;
  name: string;
  properties: { content?: string; url?: string; asset_id?: number };
};
