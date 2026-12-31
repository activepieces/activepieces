import { createAction, Property } from '@activepieces/pieces-framework';
import { pandadocAuth } from '../common/auth';
import { pandadocApi } from '../common/api';
import { pandadocProps } from '../common/props';
import { PandaDocQuery } from '../common/client';
import { metadataQuery, pandadocInputs } from '../common/inputs';
import { pandadocSchemas } from '../common/schemas';
import { DOCUMENT_STATUS_OPTIONS } from '../common/statuses';
import {
  formDropdown,
  folderDropdown,
  contactDropdown,
  memberDropdown,
  tagDropdown,
  customTagInput,
  templateFilterSingleDropdown,
} from '../common/dynamic-dropdowns';

export const findDocument = createAction({
  auth: pandadocAuth,
  name: 'findDocument',
  classification: 'SEARCH',
  displayName: 'Find Documents',
  description: 'Finds documents using filters such as name, status, template, folder, contact and dates.',
  audience: 'human',
  aiMetadata: {
    description: 'Search PandaDoc documents with filters (text, status, template, folder, contact, tag, dates, metadata). Read-only.',
    idempotent: true,
  },
  props: {
    q: Property.ShortText({ displayName: 'Search Text', description: 'Matches the document name or reference number.', required: false }),
    id: Property.ShortText({ displayName: 'Document ID', description: 'Only the document with this ID.', required: false }),
    status: Property.StaticDropdown({
      displayName: 'Status',
      description: 'Only documents with this status.',
      required: false,
      options: { options: DOCUMENT_STATUS_OPTIONS },
    }),
    status__ne: Property.StaticDropdown({
      displayName: 'Exclude Status',
      description: 'Leave out documents with this status.',
      required: false,
      options: { options: DOCUMENT_STATUS_OPTIONS },
    }),
    template_id: templateFilterSingleDropdown,
    form_id: formDropdown,
    folder_uuid: { ...folderDropdown, description: 'Only documents in this folder. Lists top-level folders only.' },
    contact_id: contactDropdown,
    membership_id: memberDropdown,
    tag: { ...tagDropdown, description: 'Only documents with this tag.' },
    custom_tag: { ...customTagInput, description: 'Used when Tag is Custom. Empty: documents are not filtered by tag.' },
    created_from: Property.DateTime({ displayName: 'Created From', description: 'On or after this time (UTC).', required: false, width: 'half', placeholder: '2026-01-31 00:00' }),
    created_to: Property.DateTime({ displayName: 'Created To', description: 'Before this time (UTC).', required: false, width: 'half', placeholder: '2026-02-01 00:00' }),
    completed_from: Property.DateTime({ displayName: 'Completed From', description: 'On or after this time (UTC).', required: false, width: 'half', placeholder: '2026-01-31 00:00' }),
    completed_to: Property.DateTime({ displayName: 'Completed To', description: 'Before this time (UTC).', required: false, width: 'half', placeholder: '2026-02-01 00:00' }),
    modified_from: Property.DateTime({ displayName: 'Modified From', description: 'On or after this time (UTC).', required: false, width: 'half', placeholder: '2026-01-31 00:00' }),
    modified_to: Property.DateTime({ displayName: 'Modified To', description: 'Before this time (UTC).', required: false, width: 'half', placeholder: '2026-02-01 00:00' }),
    deleted: Property.Checkbox({
      displayName: 'Only Deleted Documents',
      description: 'Returns deleted documents instead of active ones.',
      required: false,
    }),
    count: pandadocProps.resultsPerPage(),
    page: pandadocProps.page(),
    order_by: Property.StaticDropdown({
      displayName: 'Order By',
      required: false,
      options: {
        options: [
          { label: 'Date Status Changed (default)', value: 'date_status_changed' },
          { label: 'Date Created (oldest first)', value: 'date_created' },
          { label: 'Date Created (newest first)', value: '-date_created' },
          { label: 'Date Modified (oldest first)', value: 'date_modified' },
          { label: 'Date Modified (newest first)', value: '-date_modified' },
          { label: 'Name (A to Z)', value: 'name' },
          { label: 'Name (Z to A)', value: '-name' },
        ],
      },
    }),
    metadata: Property.Object({
      displayName: 'Metadata Filters',
      description: 'Only documents with these metadata keys and values.',
      required: false,
      advanced: true,
    }),
  },
  propertyGroups: [
    { key: 'search', display: 'section', label: 'Search', icon: 'filter', props: ['q', 'id', 'status', 'status__ne'] },
    { key: 'related_to', display: 'section', label: 'Related To', icon: 'file', props: ['template_id', 'form_id', 'folder_uuid', 'contact_id', 'membership_id', 'tag', 'custom_tag'] },
    { key: 'dates', display: 'section', label: 'Dates', icon: 'calendar', props: ['created_from', 'created_to', 'completed_from', 'completed_to', 'modified_from', 'modified_to'] },
    { key: 'results', display: 'section', label: 'Results', icon: 'sliders', props: ['order_by', 'deleted', 'count', 'page'] },
  ],
  outputSchema: pandadocSchemas['rawFindDocuments'],
  async run({ auth, propsValue }) {
    const query: PandaDocQuery = {
      q: pandadocInputs.optionalString(propsValue.q),
      id: pandadocInputs.optionalString(propsValue.id),
      status: pandadocInputs.optionalNumber(propsValue.status),
      status__ne: pandadocInputs.optionalNumber(propsValue.status__ne),
      template_id: pandadocInputs.optionalString(propsValue.template_id),
      form_id: pandadocInputs.optionalString(propsValue.form_id),
      folder_uuid: pandadocInputs.optionalString(propsValue.folder_uuid),
      contact_id: pandadocInputs.optionalString(propsValue.contact_id),
      membership_id: pandadocInputs.optionalString(propsValue.membership_id),
      tag: pandadocInputs.pickCustom({ value: propsValue.tag, custom: propsValue.custom_tag }),
      created_from: pandadocInputs.optionalString(propsValue.created_from),
      created_to: pandadocInputs.optionalString(propsValue.created_to),
      completed_from: pandadocInputs.optionalString(propsValue.completed_from),
      completed_to: pandadocInputs.optionalString(propsValue.completed_to),
      modified_from: pandadocInputs.optionalString(propsValue.modified_from),
      modified_to: pandadocInputs.optionalString(propsValue.modified_to),
      deleted: propsValue.deleted === true ? true : undefined,
      count: pandadocInputs.boundedCount({ value: propsValue.count, label: 'Results per Page' }),
      page: pandadocInputs.positivePage(propsValue.page),
      order_by: pandadocInputs.optionalString(propsValue.order_by),
      ...metadataQuery(propsValue.metadata),
    };
    return pandadocApi.listDocumentsRaw({ apiKey: auth.secret_text, query });
  },
});
