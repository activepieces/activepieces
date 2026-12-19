import { HttpMethod } from '@activepieces/pieces-common';
import { Property } from '@activepieces/pieces-framework';
import { robinreachAuth } from '../auth';
import { robinreachApi } from './client';

export const robinreachProps = {
  brand: ({ description }: { description: string }) =>
    Property.Dropdown({
      auth: robinreachAuth,
      displayName: 'Brand',
      description,
      required: false,
      refreshers: [],
      options: async ({ auth }) => brandOptions(auth?.secret_text),
    }),
  requiredBrand: ({ description }: { description: string }) =>
    Property.Dropdown({
      auth: robinreachAuth,
      displayName: 'Brand',
      description,
      required: true,
      refreshers: [],
      options: async ({ auth }) => brandOptions(auth?.secret_text),
    }),
  profiles: () =>
    Property.MultiSelectDropdown({
      auth: robinreachAuth,
      displayName: 'Social Profiles',
      description: 'The connected accounts of the brand to post to.',
      required: true,
      refreshers: ['brandId'],
      options: async ({ auth, brandId }) =>
        robinreachApi.text(brandId) === undefined
          ? {
              options: [],
              disabled: true,
              placeholder: 'Please select a brand first',
            }
          : loadOptions({
              apiKey: auth?.secret_text,
              path: '/social_profiles',
              brandId: robinreachApi.text(brandId),
              emptyText:
                'No social profiles found. Connect one in RobinReach first.',
              toOption: (profile) =>
                labelled({
                  id: profile['id'],
                  label: [profile['name'], profile['platform']]
                    .filter((part) => typeof part === 'string')
                    .join(' · '),
                }),
            }),
    }),
  post: ({ description }: { description: string }) =>
    Property.Dropdown({
      auth: robinreachAuth,
      displayName: 'Post',
      description: `${description} Lists the most recent posts; map a Post ID from an earlier step to reach any other.`,
      required: true,
      refreshers: ['brandId'],
      options: async ({ auth, brandId }) =>
        loadOptions({
          apiKey: auth?.secret_text,
          path: '/posts',
          brandId: robinreachApi.text(brandId),
          emptyText: 'No posts found.',
          toOption: (post) =>
            labelled({
              id: post['id'],
              label: `${
                String(post['content'] ?? '').slice(0, 60) || 'No text'
              } (${String(post['status'] ?? 'unknown')})`,
            }),
        }),
    }),
};

function brandOptions(apiKey: string | undefined) {
  return loadOptions({
    apiKey,
    path: '/brands',
    brandId: undefined,
    emptyText: 'No brands found.',
    toOption: (brand) => labelled({ id: brand['id'], label: brand['name'] }),
  });
}

async function loadOptions({
  apiKey,
  path,
  brandId,
  emptyText,
  toOption,
}: {
  apiKey: string | undefined;
  path: string;
  brandId: string | undefined;
  emptyText: string;
  toOption: (
    item: Record<string, unknown>
  ) => { label: string; value: string }[];
}) {
  if (apiKey === undefined) {
    return {
      options: [],
      disabled: true,
      placeholder: 'Please connect your account first',
    };
  }
  try {
    const body = await robinreachApi.call({
      apiKey,
      method: HttpMethod.GET,
      path,
      brandId,
    });
    const items = robinreachApi.records(
      robinreachApi.isRecord(body) ? body['posts'] : body
    );
    const options = items.flatMap(toOption);
    return options.length === 0
      ? { options, disabled: false, placeholder: emptyText }
      : { options, disabled: false };
  } catch (error) {
    return {
      options: [],
      disabled: true,
      placeholder:
        error instanceof Error
          ? error.message
          : 'RobinReach could not be reached.',
    };
  }
}

function labelled({
  id,
  label,
}: {
  id: unknown;
  label: unknown;
}): { label: string; value: string }[] {
  const value = robinreachApi.text(id);
  return value === undefined
    ? []
    : [{ label: robinreachApi.text(label) ?? value, value }];
}
