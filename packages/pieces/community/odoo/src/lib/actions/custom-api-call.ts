import {
  createAction,
  Property,
} from '@activepieces/pieces-framework';
import { odooAuth } from '../auth';
import Odoo from '../../commom/index';
import { odooRpc } from '../common/client';

export const customOdooApiCall = createAction({
  name: 'custom_odoo_api_call',
  classification: 'WRITE',
  displayName: 'Custom API Call',
  description: 'Call any Odoo model method over XML-RPC.',
  audience: 'human',
  aiMetadata: { description: 'Invokes any Odoo model method over XML-RPC (e.g. search, read, search_read, create, write, unlink) with arbitrary positional and keyword arguments. Use as an escape hatch when no dedicated Odoo action covers the operation. Idempotency depends on the method called: reads and searches are safe to repeat, while create, write, and unlink are not.', idempotent: false },
  auth: odooAuth,
  props: {
    model: Property.ShortText({
      displayName: 'Model',
      description: 'Technical model name.',
      placeholder: 'res.partner',
      required: true,
    }),
    method: Property.StaticDropdown({
      displayName: 'Method',
      description: 'The model method to call.',
      options: {
        options: [
          { value: 'read', label: 'Read' },
          { value: 'search_read', label: 'Search and Read' },
          { value: 'search_count', label: 'Count' },
          { value: 'search', label: 'Search' },
          { value: 'create', label: 'Create' },
          { value: 'write', label: 'Update' },
          { value: 'unlink', label: 'Delete' },
          { value: 'fields_get', label: 'Get Fields' },
        ],
      },
      required: true,
    }),
    method_params: Property.DynamicProperties({
      auth: odooAuth,
      displayName: '',
      required: true,
      refreshers: ['method'],
      props: async ({ method }) => {
        if (!method) return {};

        type propsKey =
          | 'search'
          | 'search_count'
          | 'search_read'
          | 'read'
          | 'create'
          | 'write'
          | 'unlink'
          | 'fields_get';

        const propsMap = {
          read: {
            record_ids: Property.Array({
              displayName: 'Record IDs',
              description: 'IDs of the records to read.',
              required: true,
            }),
            fields: Property.Array({
              displayName: 'Fields',
              description: 'Field names to return. Empty: all fields.',
              required: false,
            }),
          },
          search: {
            domain: Property.Json({
              displayName: 'Domain',
              description: 'List of [field, operator, value] criteria.',
              defaultValue: [['is_company', '=', true]],
              required: false,
            }),
            limit: Property.Number({
              displayName: 'Limit',
              description: 'Records to return.',
              required: false,
            }),
            offset: Property.Number({
              displayName: 'Offset',
              description:
                'Records to skip.',
              required: false,
            }),
          },
          search_read: {
            domain: Property.Json({
              displayName: 'Domain',
              description: 'List of [field, operator, value] criteria.',
              defaultValue: [['is_company', '=', true]],
              required: false,
            }),
            fields: Property.Array({
              displayName: 'Fields',
              description: 'Field names to return. Empty: all fields.',
              required: false,
            }),
            limit: Property.Number({
              displayName: 'Limit',
              description: 'Records to return.',
              required: false,
            }),
            offset: Property.Number({
              displayName: 'Offset',
              description:
                'Records to skip.',
              required: false,
            }),
          },
          search_count: {
            domain: Property.Json({
              displayName: 'Domain',
              description: 'List of [field, operator, value] criteria.',
              defaultValue: [['is_company', '=', true]],
              required: false,
            }),
          },
          create: {
            values: Property.Object({
              displayName: 'Values',
              description: 'Field names and values.',
              required: true,
            }),
          },
          write: {
            record_id: Property.Number({
              displayName: 'Record ID',
              description: 'ID of the record to update',
              required: true,
            }),
            values: Property.Object({
              displayName: 'Values',
              description: 'Field names and new values.',
              required: true,
            }),
          },
          unlink: {
            record_id: Property.Number({
              displayName: 'Record ID',
              description: 'ID of the record to delete',
              required: true,
            }),
          },
          fields_get: {
            attributes: Property.Array({
              displayName: 'Attributes',
              description: 'Field attributes to return, like string or type.',
              required: false,
              defaultValue: ['string', 'help', 'type'],
            }),
          },
        };

        const key = method as unknown as string;
        if (key in propsMap) {
          return propsMap[key as propsKey];
        }

        return {};
      },
    }),
  },
  async run({ auth, propsValue }) {
    const { props: { base_url, database, username, api_key } } = auth;
    const { model, method, method_params } = propsValue;

    const odoo = new Odoo({
      url: base_url,
      port: odooRpc.resolvePort(auth.props.port),
      db: database,
      username: username,
      password: api_key,
    });

    try {
      await odoo.connect();
      let params: any[] = [];
      let tempParams: any[] = [];
      const tempKwParams: any = {};

      switch (method) {
        case 'search_read': {
          const { domain, fields, limit, offset } = method_params;

          tempParams = [domain || []];

          if (fields && fields.length > 0) tempKwParams.fields = fields;
          if (offset !== undefined) tempKwParams.offset = offset;
          if (limit !== undefined) tempKwParams.limit = limit;

          params = [tempParams, tempKwParams];
          break;
        }
        case 'read': {
          const { record_ids, fields } = method_params;

          const parsedIds = Array.isArray(record_ids)
            ? record_ids.map(id => parseInt(id, 10))
            : [];

          params = [parsedIds.length > 0 ? [parsedIds] : [], fields ? { fields } : {}];
          break;
        }
        case 'search': {
          const { domain, limit, offset } = method_params;
          tempParams = [domain || []];

          if (offset !== undefined) tempKwParams.offset = offset;
          if (limit !== undefined) tempKwParams.limit = limit;

          params = [tempParams, tempKwParams];
          break;
        }
        case 'search_count': {
          const { domain } = method_params;
          tempParams = [domain || []];
          params = [tempParams];
          break;
        }
        case 'create': {
          const { values } = method_params;

          tempParams = [values || {}];
          params = [tempParams];
          break;
        }
        case 'write': {
          const { record_id, values } = method_params;

          params = [[[parseInt(record_id, 10)], values || {}]];
          break;
        }
        case 'unlink': {
          const { record_id } = method_params;

          params = [record_id !== undefined ? [[parseInt(record_id, 10)]] : []];
          break;
        }
        case 'fields_get': {
          const { attributes } = method_params;

          params = [[], attributes && attributes.length > 0 ? { attributes } : {}];
          break;
        }
      }

      const result = await odoo.execute_kw({
        model,
        method,
        params,
      });

      return result;
    } catch (error) {
      throw new Error(`Odoo API call failed: ${error}`);
    }
  },
});

export default customOdooApiCall;
