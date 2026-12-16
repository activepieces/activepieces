import { httpClient, HttpMethod } from '@activepieces/pieces-common';
import { isNil, PieceAuth, Property, tryCatch } from '@activepieces/pieces-framework';
import { aiProps, AIProviderSelection } from './props';

async function listImageSources(ctx: { server: { apiUrl: string; token: string } }): Promise<ImageSourceOption[]> {
  const { data, error } = await tryCatch(() => httpClient.sendRequest<ImageSourceOption[]>({
    method: HttpMethod.GET,
    url: `${ctx.server.apiUrl}v1/ai-tools/image-sources`,
    headers: { Authorization: `Bearer ${ctx.server.token}` },
  }));
  return error ? [] : data.body;
}

function sourceOf(value: unknown): ImageSource | undefined {
  if (typeof value !== 'object' || isNil(value) || !('source' in value)) {
    return undefined;
  }
  return value.source === IMAGE_SOURCE.DEFAULT || value.source === IMAGE_SOURCE.FAL ? value.source : undefined;
}

function providerProperty() {
  const keys = aiProps({ modelType: 'image' }).provider;
  return Property.Dropdown<ImageProviderValue, false>({
    auth: PieceAuth.None(),
    displayName: 'Provider',
    description: 'Platform default uses the image model your admin picked.',
    required: false,
    defaultValue: { source: IMAGE_SOURCE.DEFAULT },
    refreshers: [],
    options: async (propsValue, ctx) => {
      const [sources, keyOptions] = await Promise.all([listImageSources(ctx), keys.options(propsValue, ctx)]);
      const sourceOptions = sources.flatMap((option) => {
        const source = sourceOf({ source: option.value });
        return isNil(source) ? [] : [{ label: option.label, value: { source } }];
      });
      return { ...keyOptions, options: [...sourceOptions, ...keyOptions.options] };
    },
  });
}

function modelProperty() {
  const keyModels = aiProps({ modelType: 'image' }).model;
  return Property.Dropdown<string, false>({
    auth: PieceAuth.None(),
    displayName: 'Model',
    required: false,
    refreshers: ['provider'],
    options: async (propsValue, ctx) => {
      const source = sourceOf(propsValue['provider']);
      if (source === IMAGE_SOURCE.DEFAULT) {
        return { disabled: true, options: [], placeholder: 'Uses the platform default' };
      }
      if (source === IMAGE_SOURCE.FAL) {
        const fal = (await listImageSources(ctx)).find((option) => option.value === IMAGE_SOURCE.FAL);
        return { disabled: false, placeholder: 'Select a fal.ai model', options: fal?.models ?? [] };
      }
      return keyModels.options(propsValue, ctx);
    },
  });
}

export const imageSources = {
  providerProperty,
  modelProperty,
  sourceOf,
};

export const IMAGE_SOURCE = {
  DEFAULT: 'default',
  FAL: 'fal',
} as const;

export type ImageSource = typeof IMAGE_SOURCE[keyof typeof IMAGE_SOURCE];

type ImageSourceOption = { value: string; label: string; models?: { value: string; label: string }[] };

type ImageProviderValue = AIProviderSelection | { source: ImageSource };
