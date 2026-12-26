import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { conquerorAuth } from '../auth';
import { conquerorCommon } from '../common';

export const saveKeywordsAction = createAction({
  auth: conquerorAuth,
  name: 'save_keywords',
  classification: 'WRITE',
  displayName: 'Save Keywords',
  description: "Saves keywords to a project's saved keywords list.",
  audience: 'both',
  aiMetadata: {
    description:
      "Saves up to 100 keywords to a Conqueror project's saved keywords list, optionally tagging them. Re-saving a keyword already in the list is a no-op. Tag Mode Replace removes the keywords' existing tags first, so confirm with the user before replacing tags broadly.",
    idempotent: true,
  },
  props: {
    project: conquerorCommon.projectDropdown,
    keywords: Property.Array({
      displayName: 'Keywords',
      description: 'Keywords to save, up to 100, e.g. "best seo tools".',
      required: true,
    }),
    tags: Property.Array({
      displayName: 'Tags',
      description:
        'Tags to add to every saved keyword, e.g. "blog". Up to 20; missing tags are created.',
      required: false,
    }),
    tagMode: Property.StaticDropdown({
      displayName: 'Tag Mode',
      description:
        "Append adds the tags to the keywords' existing tags. Replace removes the existing tags first and needs at least one tag.",
      required: false,
      defaultValue: 'append',
      options: {
        options: [
          { label: 'Append', value: 'append' },
          { label: 'Replace', value: 'replace' },
        ],
      },
    }),
    locationCode: conquerorCommon.locationCode,
    languageCode: conquerorCommon.languageCode,
  },
  async run(context) {
    const { project, keywords, tags, tagMode, locationCode, languageCode } =
      context.propsValue;
    const tagList =
      tags && tags.length > 0
        ? conquerorCommon.toList({ values: tags, label: 'Tags', max: 20 })
        : undefined;
    if (tagMode === 'replace' && tagList === undefined) {
      throw new Error('Tag Mode Replace needs at least one tag in Tags.');
    }
    const response = await conquerorCommon.apiCall<Record<string, unknown>>({
      auth: context.auth,
      method: HttpMethod.POST,
      path: conquerorCommon.projectPath({
        projectId: project,
        suffix: '/keywords',
      }),
      body: conquerorCommon.compact({
        keywords: conquerorCommon.toList({
          values: keywords,
          label: 'Keywords',
          max: 100,
        }),
        tags: tagList,
        tagMode,
        locationCode,
        languageCode,
      }),
    });
    return conquerorCommon.flattenRow(response);
  },
});
