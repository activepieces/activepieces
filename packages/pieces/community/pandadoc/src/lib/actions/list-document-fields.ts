import { createAction, Property } from '@activepieces/pieces-framework';
import { pandadocAuth } from '../common/auth';
import { pandadocApi } from '../common/api';
import { pandadocProps } from '../common/props';
import { pandadocInputs } from '../common/inputs';
import { pandadocSchemas } from '../common/schemas';

export const listDocumentFields = createAction({
  auth: pandadocAuth,
  name: 'list_document_fields',
  classification: 'READ',
  displayName: 'List Document Fields',
  description: 'Lists the fields of a document with their current values.',
  audience: 'both',
  aiMetadata: {
    description: 'List every field on a PandaDoc document (text, date, checkbox, signature...) with its merge field name, value, whether it is filled, and which recipient it is assigned to. Fields placed inside text are left out unless Include Inline Fields is on. Read-only.',
    idempotent: true,
  },
  props: {
    document_id: pandadocProps.documentId(),
    include_inline: Property.Checkbox({
      displayName: 'Include Inline Fields',
      description: 'Also lists fields placed inside text or tables.',
      required: false,
      defaultValue: false,
    }),
  },
  propertyGroups: [{ key: 'document', display: 'section', label: 'Document', icon: 'file', props: ['document_id', 'include_inline'] }],
  outputSchema: pandadocSchemas['fieldList'],
  async run({ auth, propsValue }) {
    return pandadocApi.listDocumentFields({
      apiKey: auth.secret_text,
      documentId: pandadocInputs.requiredString({ value: propsValue.document_id, label: 'Document ID' }),
      includeInline: propsValue.include_inline === true,
    });
  },
});
