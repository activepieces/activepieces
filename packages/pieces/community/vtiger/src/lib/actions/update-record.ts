import { MarkdownVariant, Property, createAction, tryCatch } from '@activepieces/pieces-framework';
import { vtigerAuth } from '../auth';
import {
  DROPDOWN_RECORD_CAP,
  elementTypeProperty,
  errorText,
  generateElementFields,
  moduleLabeler,
  propText,
} from '../common';
import { originalRecordEnvelopeSchema } from '../output-schemas';
import { assertModuleName, assertRecordId } from '../vtql';
import { vtwsCall, vtwsLogin, vtwsQuery } from '../vtws';

export const updateRecord = createAction({
  name: 'update_record',
  classification: 'WRITE',
  auth: vtigerAuth,
  displayName: 'Update Record',
  description: 'Change fields on an existing record.',
  audience: 'human',
  aiMetadata: {
    description:
      'Updates an existing Vtiger record, identified by its id within a given module (element type), with the supplied field values using Vtiger revise (only the sent fields change). Idempotent: re-running with the same fields leaves the record in the same state.',
    idempotent: true,
  },
  outputSchema: originalRecordEnvelopeSchema,
  props: {
    elementType: elementTypeProperty,
    id: Property.Dropdown({
      auth: vtigerAuth,
      displayName: 'Record',
      description: `Lists the first ${DROPDOWN_RECORD_CAP} records; use an expression for any other.`,
      required: true,
      refreshers: ['elementType'],
      options: async ({ auth, elementType }) => {
        const module = propText(elementType);
        if (!auth || module === '') {
          return {
            disabled: true,
            options: [],
            placeholder: 'Pick a module first.',
          };
        }
        try {
          const name = assertModuleName(module);
          const session = await vtwsLogin(auth.props);
          const records = await vtwsQuery<Record<string, unknown>>({
            creds: auth.props,
            session,
            query: `SELECT * FROM ${name} LIMIT ${DROPDOWN_RECORD_CAP};`,
          });
          const label = moduleLabeler({ creds: auth.props, module: name });
          return {
            disabled: false,
            options: await Promise.all(
              records.map(async (record) => {
                const id = typeof record['id'] === 'string' ? record['id'] : '';
                return { label: (await label(record)) || id, value: id };
              })
            ),
          };
        } catch (error) {
          return {
            disabled: true,
            options: [],
            placeholder: `Could not load records: ${errorText(error)}`,
          };
        }
      },
    }),
    changes_note: Property.MarkDown({
      value:
        "Fields open with this record's values from when the step was set up. Every value shown is sent, so newer edits in Vtiger can be overwritten.",
      variant: MarkdownVariant.WARNING,
    }),
    record: Property.DynamicProperties({
      auth: vtigerAuth,
      displayName: 'Fields',
      required: true,
      refreshers: ['id', 'elementType'],
      props: async ({ auth, id, elementType }) => {
        const module = propText(elementType);
        if (!auth || module === '') {
          return {};
        }
        const recordId = propText(id);
        if (recordId === '') {
          return generateElementFields({ auth, elementType: module, defaultValue: {}, skipFields: ['id'] });
        }
        const { data: defaultValue, error } = await tryCatch(async () => {
          const name = assertModuleName(module);
          const validId = assertRecordId({ value: recordId });
          const session = await vtwsLogin(auth.props);
          const retrieved = await vtwsCall<Record<string, unknown>>({
            creds: auth.props,
            session,
            operation: 'retrieve',
            params: { elementType: name, id: validId },
          });
          return retrieved.result;
        });
        if (error) {
          return generateElementFields({
            auth,
            elementType: module,
            defaultValue: {},
            skipFields: ['id'],
            skipBooleans: true,
          });
        }
        return generateElementFields({
          auth,
          elementType: module,
          defaultValue,
          skipFields: ['id'],
        });
      },
    }),
  },
  propertyGroups: [
    { key: 'target', display: 'section', label: 'Record to Update', icon: 'file', props: ['elementType', 'id'] },
    { key: 'changes', display: 'section', label: 'Changes', icon: 'sliders', props: ['changes_note', 'record'] },
  ],
  async run({ propsValue: { elementType, id, record }, auth }) {
    const module = assertModuleName(propText(elementType));
    const recordId = assertRecordId({ value: id });
    const session = await vtwsLogin(auth.props);
    return vtwsCall<Record<string, unknown>>({
      creds: auth.props,
      session,
      operation: 'revise',
      params: {
        elementType: module,
        element: JSON.stringify({ ...(record ?? {}), id: recordId }),
      },
    });
  },
});
