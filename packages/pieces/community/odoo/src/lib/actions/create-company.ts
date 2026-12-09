import { createAction, Property } from "@activepieces/pieces-framework";
import Odoo from "../../commom/index";
import { odooAuth } from '../auth';
import { odooRpc } from '../common/client';

export default createAction({
    name: 'create_company',
    classification: 'WRITE',
    auth: odooAuth,
    displayName: 'Create or Update Company',
    description: 'Updates the company with this exact name, or creates it.',
    audience: 'human',
    aiMetadata: { description: 'Upserts a company partner (res.partner with is_company set) in Odoo by name: it searches for a company with the same name, updating it if found or creating one otherwise, setting phone and email. Use to add or refresh a company record. Not idempotent in effect — the first call may create a record and matching is by exact name.', idempotent: false },
    props: {
        name: Property.ShortText({
            displayName: 'Company Name',
            required: true,
        }),
        phone: Property.ShortText({
            displayName: 'Phone',
            required: true,
        }),
        email: Property.ShortText({
            displayName: 'Email',
            required: true,
        })
    },
    async run(context) {
        const odoo = new Odoo({
            url: context.auth.props.base_url,
            port: odooRpc.resolvePort(context.auth.props.port),
            db: context.auth.props.database,
            username: context.auth.props.username,
            password: context.auth.props.api_key,
        })

        try {
            await odoo.connect();
            const c = await odoo.saveCompany({
                name: context.propsValue['name'],
                phone: context.propsValue['phone'],
                email: context.propsValue['email'],
            });
            return `Company ${c} created!`
        } catch (err) {
            return err;
        }
    },
});

