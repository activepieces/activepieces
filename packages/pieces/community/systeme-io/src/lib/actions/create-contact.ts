import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { systemeIoAuth } from '../common/auth';
import { systemeIoCommon, systemeIoInput } from '../common/client';
import { systemeIoProps } from '../common/props';
import { systemeIoAuthTagOptions } from '../common/dropdowns';
import { systemeOps } from '../common/operations';
import { createContactActionOutputSchema } from '../output-schemas';

interface ContactField {
  field: string;
  value: string;
}

interface TagName {
  name: string;
}

export const createContact = createAction({
  auth: systemeIoAuth,
  name: 'createContact',
  classification: 'WRITE',
  displayName: 'Create Contact',
  description: 'Create a contact with fields, language and tags',
  audience: 'human',
  aiMetadata: { description: 'Creates a new contact in Systeme.io from an email plus optional locale and contact/custom fields, and can optionally tag it. Tags are controlled by a tag-source mode: none, assign existing tags by id, or create-and-assign new tags by name. Use to add someone to the CRM; each call creates a new contact and is not idempotent (repeating may produce duplicates or re-create tags). Requires an email.', idempotent: false },
  propertyGroups: [
    { key: 'contact', display: 'section', label: 'Contact', icon: 'user', props: ['email', 'locale'] },
    { key: 'fields', display: 'section', label: 'Contact Fields', icon: 'sliders', props: ['dynamicContactFields', 'customFields'] },
    { key: 'tags', display: 'section', label: 'Tags', icon: 'tag', props: ['tagSource', 'existingTags', 'newTagNames'] },
  ],
  props: {
    email: Property.ShortText({
      displayName: 'Email',
      description: 'The new contact\'s email address.',
      placeholder: 'jane@example.com',
      required: true,
    }),
    locale: Property.StaticDropdown({
      displayName: 'Language',
      description: 'The contact\'s preferred language.',
      required: false,
      defaultValue: 'en',
      options: {
        disabled: false,
        options: [
          { label: 'English', value: 'en' },
          { label: 'French', value: 'fr' },
          { label: 'Spanish', value: 'es' },
          { label: 'Italian', value: 'it' },
          { label: 'Portuguese', value: 'pt' },
          { label: 'German', value: 'de' },
          { label: 'Dutch', value: 'nl' },
          { label: 'Russian', value: 'ru' },
          { label: 'Japanese', value: 'jp' },
          { label: 'Turkish', value: 'tr' },
          { label: 'Arabic', value: 'ar' },
          { label: 'Chinese', value: 'zh' },
          { label: 'Swedish', value: 'sv' },
          { label: 'Romanian', value: 'ro' },
          { label: 'Czech', value: 'cs' },
          { label: 'Hungarian', value: 'hu' },
          { label: 'Slovak', value: 'sk' },
          { label: 'Danish', value: 'dk' },
          { label: 'Indonesian', value: 'id' },
          { label: 'Polish', value: 'pl' },
          { label: 'Greek', value: 'el' },
          { label: 'Serbian', value: 'sr' },
          { label: 'Hindi', value: 'hi' },
          { label: 'Norwegian', value: 'no' },
          { label: 'Thai', value: 'th' },
          { label: 'Albanian', value: 'sq' },
          { label: 'Slovenian', value: 'sl' },
          { label: 'Ukrainian', value: 'ua' },
        ],
      },
    }),
    dynamicContactFields: Property.DynamicProperties({
      auth: systemeIoAuth,
      displayName: 'Contact Fields',
      description: 'Fields from your Systeme.io account.',
      required: false,
      refreshers: [],
      props: async ({ auth }) => {
        if (!auth) {
          return {};
        }

        try {
          const response = await systemeIoCommon.getContactFields({
            auth: auth.secret_text,
          });

          let fields: any[] = [];
          if (Array.isArray(response)) {
            fields = response;
          } else if (response && typeof response === 'object' && response !== null) {
            const responseAny = response as any;
            if (responseAny.items && Array.isArray(responseAny.items)) {
              fields = responseAny.items;
            }
          }

          const dynamicProps: any = {};

          for (const field of fields) {
            dynamicProps[field.slug] = Property.ShortText({
              displayName: field.fieldName || field.slug,
              required: false,
            });
          }

          return dynamicProps;
        } catch (error) {
          console.error('Error fetching contact fields:', error);
          return {};
        }
      },
    }),
    customFields: systemeIoProps.contactFields,
    tagSource: Property.StaticDropdown({
      displayName: 'Tag Source',
      description: 'How to tag the new contact.',
      required: false,
      defaultValue: 'none',
      options: {
        disabled: false,
        options: [
          { label: 'No Tags', value: 'none' },
          { label: 'Use Existing Tags', value: 'existing' },
          { label: 'Create New Tags', value: 'new' },
        ],
      },
    }),
    existingTags: Property.MultiSelectDropdown({
      auth: systemeIoAuth,
      displayName: 'Existing Tags',
      description: 'Tags to add to the contact.',
      required: false,
      refreshers: ['tagSource'],
      refreshOnSearch: true,
      options: async ({ auth, tagSource }, ctx) => {
        if (!auth || tagSource !== 'existing') {
          return {
            disabled: true,
            placeholder: tagSource === 'new' ? 'Not needed when creating new tags' : 
                        tagSource === 'none' ? 'Not needed when no tags selected' : 
                        'Please connect your account first',
            options: [],
          };
        }

        return systemeIoAuthTagOptions({ apiKey: auth.secret_text, searchValue: ctx?.searchValue });
      },
    }),
    newTagNames: Property.Array({
      displayName: 'New Tag Names',
      description: 'Tags to create, or reuse when the name exists, then add.',
      required: false,
      properties: {
        name: Property.ShortText({
          displayName: 'Tag Name',
          placeholder: 'VIP customer',
          required: true,
        }),
      },
    }),
  },
  outputSchema: createContactActionOutputSchema,
  async run(context) {
    const { 
      email, 
      locale, 
      dynamicContactFields,
      customFields,
      tagSource,
      existingTags,
      newTagNames
    } = context.propsValue;
    
    const fields: any[] = [];
    
    if (dynamicContactFields && typeof dynamicContactFields === 'object') {
      const fieldsObj = dynamicContactFields as Record<string, any>;
      for (const key in fieldsObj) {
        if (Object.prototype.hasOwnProperty.call(fieldsObj, key)) {
          const value = fieldsObj[key];
          if (value !== undefined && value !== null && value !== '') {
            fields.push({
              slug: key,
              value: String(value)
            });
          }
        }
      }
    }

    if (customFields && Array.isArray(customFields)) {
      for (const field of customFields as ContactField[]) {
        if (field.field && field.value) {
          fields.push({
            slug: field.field,
            value: field.value
          });
        }
      }
    }

    const contactData: any = {
      email,
    };

    if (locale) contactData.locale = locale;
    if (fields.length > 0) contactData.fields = fields;

    const contact = await systemeIoCommon.apiCall<{ id: number }>({
      method: HttpMethod.POST,
      url: '/contacts',
      body: contactData,
      auth: context.auth.secret_text,
    });

    const tagResults = [];
    let newTagsCreated = 0;
    
    if (tagSource === 'existing' && existingTags && existingTags.length > 0 && contact.id) {
      for (const tagId of existingTags) {
        try {
          const tagResponse = await systemeIoCommon.apiCall({
            method: HttpMethod.POST,
            url: `/contacts/${contact.id}/tags`,
            body: {
              tagId: tagId,
            },
            auth: context.auth.secret_text,
          });
          
          tagResults.push({
            tagId,
            success: true,
            response: tagResponse,
          });
        } catch (error) {
          tagResults.push({
            tagId,
            success: false,
            error: error instanceof Error ? error.message : 'Unknown error',
          });
        }
      }
    } else if (tagSource === 'new' && newTagNames && Array.isArray(newTagNames)) {
      for (const tagNameObj of newTagNames as TagName[]) {
        const tagName = tagNameObj.name;
        if (!tagName || tagName.trim() === '') continue;
        
        try {
          const tag = await systemeOps.getOrCreateTag({ apiKey: context.auth.secret_text, name: tagName });
          if (tag.created) {
            newTagsCreated += 1;
          }
          const tagId = systemeIoInput.requireId({ value: tag.id, name: 'Tag ID' });
          const tagAssignResponse = await systemeIoCommon.apiCall({
            method: HttpMethod.POST,
            url: `/contacts/${contact.id}/tags`,
            body: {
              tagId,
            },
            auth: context.auth.secret_text,
          });

          tagResults.push({
            tagId,
            tagName: tagName,
            success: true,
            response: tagAssignResponse,
          });
        } catch (error) {
          tagResults.push({
            tagId: tagName,
            tagName: tagName,
            success: false,
            error: error instanceof Error ? error.message : 'Unknown error',
          });
        }
      }
    }

    return {
      contact,
      tagResults,
      tagSource,
      totalTagsAssigned: tagResults.filter(t => t.success).length,
      dynamicFieldsProcessed: dynamicContactFields ? Object.keys(dynamicContactFields).filter(key => 
        dynamicContactFields[key] !== undefined && 
        dynamicContactFields[key] !== null && 
        dynamicContactFields[key] !== ''
      ).length : 0,
      customFieldsProcessed: customFields ? customFields.length : 0,
      newTagsCreated,
    };
  },
});
