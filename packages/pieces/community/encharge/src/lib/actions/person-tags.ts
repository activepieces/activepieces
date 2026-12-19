import { HttpMethod } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { enchargeAuth } from '../auth';
import { enchargeApi } from '../common/client';
import { enchargeProps } from '../common/props';

export const addTagAction = createAction({
  auth: enchargeAuth,
  name: 'add_tag_to_person',
  displayName: 'Add Tag to Person',
  description: 'Add one or more tags to a person',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Adds one or more tags to an existing person, found by email, user ID or Encharge ID. Tags the person already has stay. The person must exist; Create or Update Person can create a person and tag them in one step. Safe to retry.',
    idempotent: true,
  },
  props: {
    identifierType: enchargeProps.identifierType(),
    identifier: enchargeProps.identifier(),
    tags: enchargeProps.tags({ description: 'The tags to add. For a tag that is not in the list yet, use New Tags.' }),
    newTags: enchargeProps.newTags(),
  },
  async run({ auth, propsValue }) {
    return changeTags({
      apiKey: auth.props.apiKey,
      method: HttpMethod.POST,
      by: propsValue.identifierType,
      value: propsValue.identifier,
      tags: [...enchargeApi.texts(propsValue.tags), ...enchargeApi.texts(propsValue.newTags)],
    });
  },
});

export const removeTagAction = createAction({
  auth: enchargeAuth,
  name: 'remove_tag_from_person',
  displayName: 'Remove Tag from Person',
  description: 'Remove one or more tags from a person',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Removes one or more tags from an existing person, found by email, user ID or Encharge ID. The tags themselves stay in the account and other tags of the person are untouched. Safe to retry.',
    idempotent: true,
  },
  props: {
    identifierType: enchargeProps.identifierType(),
    identifier: enchargeProps.identifier(),
    tags: enchargeProps.tags({ description: 'The tags to take off the person.' }),
  },
  async run({ auth, propsValue }) {
    return changeTags({
      apiKey: auth.props.apiKey,
      method: HttpMethod.DELETE,
      by: propsValue.identifierType,
      value: propsValue.identifier,
      tags: enchargeApi.texts(propsValue.tags),
    });
  },
});

async function changeTags({
  apiKey,
  method,
  by,
  value,
  tags,
}: {
  apiKey: string;
  method: HttpMethod;
  by: unknown;
  value: unknown;
  tags: string[];
}) {
  const identity = enchargeApi.person({ by, value });
  const chosen = enchargeApi.texts(tags);
  if (chosen.length === 0) {
    throw new Error('Choose at least one tag.');
  }
  await enchargeApi.call({ apiKey, method, path: '/tags', body: { tag: chosen.join(','), [identity.key]: identity.value } });
  return { tags: chosen.join(', '), found_by: identity.key, person: identity.value };
}
