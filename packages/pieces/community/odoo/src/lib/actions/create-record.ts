import { createAction, Property } from "@activepieces/pieces-framework";
import Odoo from "../../commom/index";
import { odooAuth } from '../auth';
import { odooRpc } from '../common/client';
import { createRecordOutputSchema } from '../output-schemas';

export default createAction({
    name: 'create_record',
    classification: 'WRITE',
    auth: odooAuth,
    displayName: 'Custom Create Record',
    description: 'Create a record in any Odoo model from a JSON object.',
    audience: 'human',
    aiMetadata: { description: 'Creates a new record in any Odoo model via the XML-RPC create call, given a model name and a JSON object of field names to values, and returns the new record id. Use this generic writer when no model-specific create action fits. Not idempotent — each call inserts a new record.', idempotent: false },
    outputSchema: createRecordOutputSchema,
    props: {
        model: Property.ShortText({
            displayName: 'Model',
            description: 'Technical model name.',
            placeholder: 'res.partner',
            required: true,
            defaultValue: 'res.partner',
        }),
        fields: Property.Json({
            displayName: 'Fields and Values',
            description: 'Field names and values as a JSON object.',
            required: true,
            defaultValue: {
                "name": "New Partner",
                "email": "newpartner@example.com"
            },
        })
    },
    async run(context) {
        const odoo = new Odoo({
            url: context.auth.props.base_url,
            port: odooRpc.resolvePort(context.auth.props.port),
            db: context.auth.props.database,
            username: context.auth.props.username,
            password: context.auth.props.api_key,
        });

        try {
            await odoo.connect();
            const fields = context.propsValue.fields;
            const model = context.propsValue.model;
            const recordId = await odoo.createRecord({ model, fields });
            return { id: recordId };
        } catch (err) {
            return err;
        }
    }
});

