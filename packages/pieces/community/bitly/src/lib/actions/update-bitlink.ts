import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { bitlinkPath, bitlyApiCall, normalizeBitlinkId } from '../common/client';
import { bitlyAuth } from '../common/auth';
import { bitlinkDropdown, groupGuid, optionalText, parseTriState, toStringList, tristateOptions } from '../common/props';
import { bitlinkOutputSchema } from '../common/schemas';

export const updateBitlinkAction = createAction({
  auth: bitlyAuth,
  name: 'update_bitlink',
  classification: 'WRITE',
  displayName: 'Update Bitlink',
  description: 'Modify properties of an existing Bitlink.',
  audience: 'human',
  outputSchema: bitlinkOutputSchema,
  aiMetadata: { description: 'Updates properties of an existing Bitlink identified by its Bitlink ID, including title, archive status (unchanged unless set), tags (overwrites existing), and mobile app deeplinks. Use to edit or re-tag a known short link; at least one field must be provided. Idempotent: applying the same values repeatedly yields the same final state.', idempotent: true },
  props: {
    group_guid: groupGuid,
    bitlink: bitlinkDropdown,
    changes_info: Property.MarkDown({
      value: 'Title and tags left empty keep their current value.',
      variant: MarkdownVariant.INFO,
    }),
    title: Property.ShortText({
      displayName: 'Title',
      description: 'Empty keeps the current title.',
      required: false,
    }),
    archived: Property.StaticDropdown<string>({
      displayName: 'Archived',
      description: 'Yes archives the link, No makes it active again. Empty keeps its current state.',
      required: false,
      options: tristateOptions,
    }),
    tags: Property.Array({
      displayName: 'Tags',
      description: 'Replaces all current tags. Empty keeps them.',
      required: false,
    }),
    app_uri_path: Property.ShortText({
      displayName: 'App Path',
      description: 'Path inside the app.',
      placeholder: '/product/123',
      required: false,
      width: 'half',
    }),
    install_url: Property.LongText({
      displayName: 'App Install URL',
      description: 'Where people without the app can install it.',
      placeholder: 'https://apps.apple.com/app/id123456789',
      required: false,
    }),
    os: Property.StaticDropdown({
      displayName: 'Mobile OS',
      description: 'Platform it targets.',
      required: false,
      width: 'half',
      options: {
        disabled: false,
        options: [
          { label: 'iOS', value: 'ios' },
          { label: 'Android', value: 'android' },
        ],
      },
    }),
    install_type: Property.StaticDropdown({
      displayName: 'Install Type',
      description: 'What happens when the app is not installed.',
      required: false,
      options: {
        disabled: false,
        options: [
          { label: 'No Install', value: 'no_install' },
          { label: 'Auto Install', value: 'auto_install' },
          { label: 'Promote Install', value: 'promote_install' },
        ],
      },
    }),
  },
  propertyGroups: [
    {
      key: 'target',
      display: 'section',
      label: 'Link to Update',
      icon: 'send',
      props: ['group_guid', 'bitlink'],
    },
    {
      key: 'changes',
      display: 'section',
      label: 'Changes',
      icon: 'tag',
      props: ['changes_info', 'title', 'tags', 'archived'],
    },
    {
      key: 'deeplink',
      display: 'section',
      label: 'Mobile App Deeplink',
      icon: 'sliders',
      props: ['app_uri_path', 'os', 'install_url', 'install_type'],
    },
  ],
  async run(context) {
    const { bitlink, title, archived, tags, app_uri_path, install_url, os, install_type } = context.propsValue;
    const id = normalizeBitlinkId(bitlink);
    const deeplink = {
      ...(optionalText(app_uri_path) ? { app_uri_path: optionalText(app_uri_path) } : {}),
      ...(optionalText(install_url) ? { install_url: optionalText(install_url) } : {}),
      ...(optionalText(os) ? { os: optionalText(os) } : {}),
      ...(optionalText(install_type) ? { install_type: optionalText(install_type) } : {}),
    };
    const archivedRaw: unknown = archived;
    const archivedValue = archivedRaw === false ? undefined : parseTriState({ value: archivedRaw, label: 'Archived' });
    const body = buildUpdateBody({ title, archived: archivedValue, tags });
    const fullBody = Object.keys(deeplink).length > 0 ? { ...body, deeplinks: [deeplink] } : body;
    if (Object.keys(fullBody).length === 0) {
      throw new Error('No fields were provided to update. Please provide a title, tags, archive status, or deeplinks.');
    }
    return bitlyApiCall({
      method: HttpMethod.PATCH,
      auth: context.auth.props,
      resourceUri: `/bitlinks/${bitlinkPath(id)}`,
      body: fullBody,
      operation: 'update Bitlink',
    });
  },
});

export function buildUpdateBody({
  title,
  archived,
  tags,
}: {
  title: unknown;
  archived: boolean | undefined;
  tags: unknown;
}): Record<string, unknown> {
  const titleText = optionalText(title);
  const cleanedTags = toStringList(tags);
  const tagList = cleanedTags !== undefined && cleanedTags.length > 0 ? cleanedTags : undefined;
  return {
    ...(titleText !== undefined ? { title: titleText } : {}),
    ...(archived !== undefined ? { archived } : {}),
    ...(tagList !== undefined ? { tags: tagList } : {}),
  };
}
