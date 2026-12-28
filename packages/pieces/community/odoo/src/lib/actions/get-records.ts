import { createAction, Property } from "@activepieces/pieces-framework";
import Odoo from "../../commom/index";
import { odooAuth } from '../auth';
import { odooRpc } from '../common/client';
import * as z from 'zod/mini'
import { propsValidation } from '@activepieces/pieces-common';

export default createAction({
    name: 'get_records',
    classification: 'SEARCH',
    auth: odooAuth,
    displayName: 'Custom Search Records',
    description: 'Search any Odoo model and read the matching records.',
    audience: 'human',
    aiMetadata: { description: 'Searches and reads records from any Odoo model via the XML-RPC search_read call, returning the chosen fields with optional offset/limit paging. Supply a model name and an optional Odoo domain (a list of [field, operator, value] criteria); an empty domain returns all records of the model. Read-only and idempotent. Use this generic reader when no model-specific get action fits.', idempotent: true },
    propertyGroups: [
        { key: 'records', display: 'section', label: 'Records', icon: 'filter', props: ['model', 'domain'] },
        { key: 'results', display: 'section', label: 'Results', icon: 'sliders', props: ['fields', 'order', 'limit', 'offset'] },
    ],
    props: {
        model: Property.ShortText({
            displayName: 'Model',
            description: 'Technical model name.',
            placeholder: 'res.partner',
            required: true,
            defaultValue: 'res.partner',
        }),
        domain: Property.Json({
            displayName: 'Filter',
            required: false,
            description: 'Odoo domain. The default keeps companies only.',
            defaultValue: [
                ["is_company", "=", true],
            ],
        }),
        fields: Property.Array({
            displayName: 'Fields',
            description: 'Field names to return. Empty: all fields.',
            required: false,
          }),
        offset: Property.Number({
            displayName: 'Offset',
            description: 'Records to skip, for paging.',
            required: false,
            width: 'half',
        }),
        limit: Property.Number({
            displayName: 'Limit',
            description: 'Records to return. Empty: all.',
            required: false,
            width: 'half',
        }),
        order: Property.ShortText({
            displayName: 'Sort Order',
            description: 'Field names with asc or desc, comma-separated. Empty: Odoo\'s order.',
            placeholder: 'create_date desc',
            required: false,
        }),
    },
    async run(context) {
        await propsValidation.validateZod(context.propsValue, {
            limit: z.optional(z.number().check(z.minimum(1))),
        });

        const odoo = new Odoo({
            url: context.auth.props.base_url,
            port: odooRpc.resolvePort(context.auth.props.port),
            db: context.auth.props.database,
            username: context.auth.props.username,
            password: context.auth.props.api_key,
        })

        try {
            await odoo.connect();
            const domainArray = context.propsValue.domain
            ? (context.propsValue.domain as unknown as any[])
            : [];
            return await odoo.getRecords({model: context.propsValue.model, domain: domainArray, fields: context.propsValue.fields, offset: context.propsValue.offset, limit: context.propsValue.limit, order: context.propsValue.order || undefined})
        } catch (err) {
            return err
        }
    }
});
