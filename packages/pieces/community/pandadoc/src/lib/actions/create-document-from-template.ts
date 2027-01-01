import { createAction, Property, MarkdownVariant } from '@activepieces/pieces-framework';
import { pandadocAuth } from '../common/auth';
import { pandadocApi } from '../common/api';
import { pandadocInputs } from '../common/inputs';
import { pandadocSchemas } from '../common/schemas';
import {
  templateDropdown,
  folderDropdown,
  recipientRoleDropdown,
  customRecipientRoleInput,
  tagDropdown,
  customTagInput,
  templateFields,
} from '../common/dynamic-dropdowns';

export const createDocumentFromTemplate = createAction({
  auth: pandadocAuth,
  name: 'createDocumentFromTemplate',
  classification: 'WRITE',
  displayName: 'Create Document from Template',
  description: 'Creates a document from a PandaDoc Template.',
  audience: 'human',
  aiMetadata: {
    description:
      'Create a new PandaDoc document from a template, with recipients, merge-field values, variables, folder, tags and metadata. Not idempotent: each call creates another document.',
    idempotent: false,
  },
  props: {
    template_uuid: templateDropdown,
    name: Property.ShortText({
      displayName: 'Document Name',
      required: true,
      placeholder: 'Proposal for Acme',
    }),
    recipients: Property.Array({
      displayName: 'Recipients',
      description: 'Each recipient needs an email or a phone number.',
      required: true,
      properties: {
        email: Property.ShortText({ displayName: 'Email', required: false, placeholder: 'jane@example.com' }),
        phone: Property.ShortText({ displayName: 'Phone', required: false, placeholder: '+14155550123' }),
        first_name: Property.ShortText({ displayName: 'First Name', required: false }),
        last_name: Property.ShortText({ displayName: 'Last Name', required: false }),
        role: recipientRoleDropdown,
        custom_role: customRecipientRoleInput,
        signing_order: Property.Number({ displayName: 'Signing Order', description: 'Lower numbers sign first.', required: false }),
      },
    }),
    fields_note: Property.MarkDown({
      value: 'Only template fields with a merge field name are listed. Fields left empty keep the template default.',
      variant: MarkdownVariant.INFO,
    }),
    fields: templateFields,
    tokens: Property.Array({
      displayName: 'Variables',
      description: 'Values for the variables in the template.',
      required: false,
      properties: {
        name: Property.ShortText({ displayName: 'Variable Name', required: true, placeholder: 'Client.Company' }),
        value: Property.ShortText({ displayName: 'Variable Value', required: true }),
      },
    }),
    folder_uuid: { ...folderDropdown, description: 'Lists top-level folders only.' },
    tags: Property.Array({
      displayName: 'Tags',
      description: 'Used to filter documents in PandaDoc.',
      required: false,
      properties: {
        tag: tagDropdown,
        custom_tag: customTagInput,
      },
    }),
    metadata: Property.Object({
      displayName: 'Metadata',
      description: 'Extra keys and values to store with the document.',
      required: false,
    }),
    wait_until_ready: Property.Checkbox({
      displayName: 'Wait Until Ready to Send',
      description: 'Waits until a Send Document step can follow. Fails after 90 seconds.',
      required: false,
      defaultValue: false,
    }),
  },
  propertyGroups: [
    { key: 'document', display: 'section', label: 'Document', icon: 'file', props: ['template_uuid', 'name'] },
    { key: 'recipients', display: 'section', label: 'Recipients', icon: 'users', props: ['recipients'] },
    { key: 'template_values', display: 'section', label: 'Template Values', icon: 'text', props: ['fields_note', 'fields', 'tokens'] },
    { key: 'organize', display: 'section', label: 'Organize', icon: 'tag', props: ['folder_uuid', 'tags', 'metadata'] },
  ],
  outputSchema: pandadocSchemas['rawCreatedDocument'],
  async run({ auth, propsValue }) {
    const fields = pandadocInputs.fieldValues(propsValue.fields);
    const tokens = pandadocInputs.tokenList(propsValue.tokens);
    const tags = (propsValue.tags ?? []).flatMap((item) => {
      const tag = pandadocInputs.pickCustom({ value: readKey({ item, key: 'tag' }), custom: readKey({ item, key: 'custom_tag' }) });
      return tag === undefined ? [] : [tag];
    });
    const metadata = pandadocInputs.stringRecord(propsValue.metadata);
    const body = {
      template_uuid: pandadocInputs.requiredString({ value: propsValue.template_uuid, label: 'Template' }),
      name: pandadocInputs.requiredString({ value: propsValue.name, label: 'Document Name' }),
      recipients: pandadocInputs.recipients(propsValue.recipients),
      ...(Object.keys(fields).length > 0 ? { fields } : {}),
      ...(tokens.length > 0 ? { tokens } : {}),
      ...(propsValue.folder_uuid ? { folder_uuid: propsValue.folder_uuid } : {}),
      ...(tags.length > 0 ? { tags } : {}),
      ...(Object.keys(metadata).length > 0 ? { metadata } : {}),
    };
    return pandadocApi.createDocumentRaw({ apiKey: auth.secret_text, body, waitForDraft: propsValue.wait_until_ready === true });
  },
});

function readKey({ item, key }: { item: unknown; key: string }): unknown {
  return item !== null && typeof item === 'object' ? Reflect.get(item, key) : undefined;
}
