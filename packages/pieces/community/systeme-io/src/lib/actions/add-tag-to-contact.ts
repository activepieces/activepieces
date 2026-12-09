import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { systemeIoAuth } from '../common/auth';
import { systemeIoCommon, systemeIoInput } from '../common/client';
import { systemeIoProps } from '../common/props';
import { systemeIoAuthTagOptions } from '../common/dropdowns';
import { systemeOps } from '../common/operations';
import { addTagToContactActionOutputSchema } from '../output-schemas';

export const addTagToContact = createAction({
  auth: systemeIoAuth,
  name: 'addTagToContact',
  classification: 'WRITE',
  displayName: 'Add Tag to Contact',
  description: 'Add an existing or a new tag to a contact',
  audience: 'human',
  aiMetadata: { description: 'Assigns a tag to an existing Systeme.io contact, identified by contact id. Operates in two modes: reference an existing tag by id, or create a brand-new tag by name and then assign it. Use to label or segment a known contact; assigning an existing tag is effectively idempotent, and the create-new-tag mode reuses an existing tag with the same name instead of creating a duplicate.', idempotent: false },
  propertyGroups: [
    { key: 'contact', display: 'section', label: 'Contact to Tag', icon: 'user', props: ['contactId'] },
    { key: 'tag', display: 'section', label: 'Tag', icon: 'tag', props: ['tagSource', 'existingTagId', 'newTagName'] },
  ],
  props: {
    contactId: systemeIoProps.contactIdDropdown,
    tagSource: Property.StaticDropdown({
      displayName: 'Tag Source',
      description: 'Use one of your tags or create one by name.',
      display: 'cards',
      required: true,
      defaultValue: 'existing',
      options: {
        disabled: false,
        options: [
          { label: 'Existing', value: 'existing', description: 'Your tags', icon: 'tag' },
          { label: 'New', value: 'new', description: 'By name', icon: 'type' },
        ],
      },
    }),
    existingTagId: Property.Dropdown({
      auth: systemeIoAuth,
      displayName: 'Existing Tag',
      description: 'The tag to add.',
      required: false,
      refreshers: ['tagSource'],
      refreshOnSearch: true,
      options: async ({ auth, tagSource }, ctx) => {
        if (tagSource === 'new') {
          return {
            disabled: true,
            options: [],
            placeholder: 'Only needed for an existing tag',
          };
        }
        if (!auth || tagSource !== 'existing') {
          return {
            disabled: true,
            placeholder: 'Please connect your account first',
            options: [],
          };
        }

        return systemeIoAuthTagOptions({ apiKey: auth.secret_text, searchValue: ctx?.searchValue });
      },
    }),
    newTagName: Property.ShortText({
      displayName: 'New Tag Name',
      description: 'Only for a new tag. An existing tag with this name is reused.',
      placeholder: 'VIP customer',
      required: false,
    }),
  },
  outputSchema: addTagToContactActionOutputSchema,
  async run(context) {
    const { contactId, tagSource, existingTagId, newTagName } = context.propsValue;
    const contact = systemeIoInput.requireId({ value: contactId, name: 'Contact ID' });
    
    let tagId: string | number;
    let tagCreated = false;

    if (tagSource === 'new') {
      if (!newTagName || newTagName.trim() === '') {
        throw new Error('Type a tag name, or choose Existing and pick a tag.');
      }

      const tag = await systemeOps.getOrCreateTag({ apiKey: context.auth.secret_text, name: newTagName });
      tagId = systemeIoInput.requireId({ value: tag.id, name: 'Tag ID' });
      tagCreated = tag.created;
    } else {
      if (!existingTagId) {
        throw new Error('Pick a tag, or choose New and type a name.');
      }
      tagId = existingTagId;
    }

    const response = await systemeIoCommon.apiCall({
      method: HttpMethod.POST,
      url: `/contacts/${contact}/tags`,
      body: {
        tagId: tagId,
      },
      auth: context.auth.secret_text,
    });

    return {
      success: true,
      contactId,
      tagId,
      tagCreated,
      tagName: tagSource === 'new' ? newTagName : undefined,
      message: tagCreated 
        ? `New tag "${newTagName}" created and assigned to contact`
        : 'Existing tag successfully assigned to contact',
      response,
    };
  },
});
