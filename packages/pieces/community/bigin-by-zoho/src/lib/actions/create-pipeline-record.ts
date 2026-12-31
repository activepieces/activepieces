import { assertWriteSucceeded } from '../common/request';
import { biginOutputSchemas } from '../common/output-schemas';
import { biginAuth } from '../auth';
import { createAction, InputPropertyMap, Property } from '@activepieces/pieces-framework';
import { companyDropdown, contactsDropdown, layoutsDropdown, multiContactsDropdown, productsDropdown, SubPipelineorStageDropdown, tagsDropdown, usersDropdown } from '../common/props';
import { formatDateOnly, toBiginDateTimeValue } from '../common/helpers';
import { biginApiService } from '../common/request';

export const createPipelineRecord = createAction({
  auth: biginAuth,
  name: 'createPipeline',
  classification: 'WRITE',
  displayName: 'Create Pipeline Record',
  description: 'Creates a deal in one of your pipelines',
  audience: 'human',
  outputSchema: biginOutputSchemas.legacyAckRaw,
  propertyGroups: [
    { key: 'deal', display: 'section', label: 'Deal', icon: 'text', props: ['dealName', 'amount', 'closingDate'] },
    { key: 'pipeline', display: 'section', label: 'Pipeline', icon: 'filter', props: ['pipeline', 'subPipeline', 'stage'] },
    { key: 'links', display: 'section', label: 'Linked Records', icon: 'users', props: ['accountName', 'contactName', 'secondaryContacts', 'associatedProducts'] },
    { key: 'details', display: 'section', label: 'Details', icon: 'tag', props: ['owner', 'tag', 'additionalFields'] },
  ],
  aiMetadata: { description: 'Creates a new pipeline record (deal) in Bigin CRM with a deal name, pipeline, sub-pipeline, stage, and closing date, plus optional amount, owner, company, contact, secondary contacts, associated products, tags, and module-defined fields. Use to open a new sales opportunity. Not idempotent: each call creates a new deal.', idempotent: false },
  props: {
    dealName: Property.ShortText({
      displayName: 'Deal Name',
      placeholder: 'Website redesign',
      required: true,
    }),
    pipeline: layoutsDropdown({
      displayName: 'Pipeline',
      description: 'Sets which sub-pipelines and stages you can pick',
      module: 'Pipelines',
    }),
    subPipeline: SubPipelineorStageDropdown({
      displayName: 'Sub-Pipeline',
      description: 'Part of the pipeline this deal goes into',
      fieldLabel: 'Sub Pipeline',
      required: true,
    }),
    stage: SubPipelineorStageDropdown({
      displayName: 'Stage',
      description: 'Where the deal is now',
      fieldLabel: 'Stage',
      required: true,
    }),
    amount: Property.Number({
      displayName: 'Amount',
      description: 'Plain number, without a currency sign',
      required: false,
    }),
    secondaryContacts: multiContactsDropdown,
    closingDate: Property.DateTime({
      displayName: 'Closing Date',
      description: 'Expected or actual. Only the date is used',
      required: true,
    }),
    owner: usersDropdown(),
    accountName: companyDropdown(),
    contactName: contactsDropdown(),
    associatedProducts: productsDropdown,
    tag: tagsDropdown({ module: 'Pipelines' }),
    additionalFields: Property.DynamicProperties({
      auth: biginAuth,
      displayName: 'Additional Fields',
      description: 'Optional fields from the Pipelines module',
      refreshers: ['auth'],
      required: false,
      props: async ({ auth }): Promise<InputPropertyMap> => {
        if (!auth) return {} as InputPropertyMap;
        const { access_token, data } = auth;
        const api_domain = data['api_domain'];

        const fieldsResp = await biginApiService.fetchModuleFields(
          access_token,
          api_domain,
          'Pipelines'
        );

        const props: InputPropertyMap = {};
        for (const f of (fieldsResp.fields || []) as any[]) {
          const apiName = f.api_name as string;
          if (
            ['Deal_Name', 'Sub_Pipeline', 'Stage', 'Owner', 'Account_Name', 'Contact_Name', 'Tag', 'Pipeline', 'Associated_Products', 'Secondary_Contacts', 'Closing_Date', 'id'].includes(apiName)
          ) {
            continue;
          }
          if (f.read_only || f.field_read_only) continue;
          if (!f.view_type || f.view_type.create !== true) continue;

          const display = f.display_label || f.field_label || apiName;

          switch ((f.data_type as string)?.toLowerCase()) {
            case 'picklist': {
              const options = (f.pick_list_values || []).map((pl: any) => ({
                label: pl.display_value,
                value: pl.actual_value,
              }));
              props[apiName] = Property.StaticDropdown({
                displayName: display,
                required: false,
                options: { options },
              });
              break;
            }
            case 'multiselectpicklist': {
              const options = (f.pick_list_values || []).map((pl: any) => ({
                label: pl.display_value,
                value: pl.actual_value,
              }));
              props[apiName] = Property.StaticMultiSelectDropdown({
                displayName: display,
                required: false,
                options: { options },
              });
              break;
            }
            case 'boolean': {
              props[apiName] = Property.Checkbox({
                displayName: display,
                required: false,
              });
              break;
            }
            case 'date': {
              props[apiName] = Property.ShortText({
                displayName: display,
                description: 'Format: YYYY-MM-DD',
                required: false,
              });
              break;
            }
            case 'datetime': {
              props[apiName] = Property.DateTime({
                displayName: display,
                required: false,
              });
              break;
            }
            case 'integer':
            case 'long':
            case 'double':
            case 'decimal':
            case 'currency':
            case 'percent': {
              props[apiName] = Property.Number({
                displayName: display,
                description: apiName === 'Amount' ? 'Replaces the Amount under Deal' : undefined,
                required: false,
              });
              break;
            }
            default: {
              props[apiName] =
                apiName === 'Description'
                  ? Property.LongText({ displayName: display, required: false })
                  : Property.ShortText({ displayName: display, required: false });
            }
          }
        }

        return props;
      },
    }),
  },
  async run({ propsValue, auth }) {
    const payload: any = {
      Deal_Name: propsValue.dealName,
      Sub_Pipeline: propsValue.subPipeline,
      Stage: propsValue.stage,
    };

    if (propsValue.owner) payload.Owner = { id: propsValue.owner };
    if (propsValue.accountName)
      payload.Account_Name = { id: propsValue.accountName };
    if (propsValue.contactName)
      payload.Contact_Name = { id: propsValue.contactName };


    if (propsValue.amount) payload.Amount = propsValue.amount;
    if (!propsValue.closingDate) {
      payload.Closing_Date = formatDateOnly(new Date());
    } else {
      payload.Closing_Date = formatDateOnly(propsValue.closingDate);
    }
    if (propsValue.pipeline) {
      const pipeline = JSON.parse(propsValue.pipeline as any);
      payload.Pipeline = { id: pipeline.id, name: pipeline.name };
    }

    if (propsValue.associatedProducts) {
      payload.Associated_Products = propsValue.associatedProducts.map(
        (product: any) => {
          const p = JSON.parse(product);
          return { id: p.id, name: p.name };
        }
      );
    }
    if (propsValue.tag) {
      payload.Tag = propsValue.tag.map((t: any) => ({ name: t }));
    }

    if (propsValue.additionalFields && typeof propsValue.additionalFields === 'object') {
      for (const [apiName, value] of Object.entries(propsValue.additionalFields as Record<string, any>)) {
        if (
          value === undefined ||
          value === null ||
          (typeof value === 'string' && value.trim() === '') ||
          (Array.isArray(value) && (value as any[]).length === 0)
        ) {
          continue;
        }
        if (
          ['Deal_Name', 'Sub_Pipeline', 'Stage', 'Owner', 'Account_Name', 'Contact_Name', 'Tag', 'Pipeline', 'Associated_Products', 'Secondary_Contacts', 'Closing_Date'].includes(apiName)
        ) {
          continue;
        }
        payload[apiName] = toBiginDateTimeValue(value);
      }
    }

    
      const { access_token, data } = auth;
      const api_domain = data['api_domain'];

      const response = await biginApiService.createPipelineRecord(
        access_token,
        api_domain,
        { data: [payload] }
      );

      assertWriteSucceeded(response.data?.[0]);
      const created = response.data[0];

      if (
        propsValue.secondaryContacts &&
        Array.isArray(propsValue.secondaryContacts) &&
        created?.details?.id
      ) {
        const secondaries = (propsValue.secondaryContacts as any[])
          .map((value: any) => String(value))
          .filter((id: string) => id !== propsValue.contactName);

        if (secondaries.length > 0) {
          const contactsResponse = await biginApiService.updatePipelineRecord(
            access_token,
            api_domain,
            {
              data: [
                {
                  id: created.details.id,
                  Secondary_Contacts: secondaries.map((id: string) => ({ id })),
                },
              ],
            }
          );
          assertWriteSucceeded(contactsResponse.data?.[0]);
        }
      }

      return created;
    
  },
});
