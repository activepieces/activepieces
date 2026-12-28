import { createAction, Property } from "@activepieces/pieces-framework";
import Odoo from "../../commom/index";
import { odooAuth } from '../auth';
import { odooRpc } from '../common/client';

export default createAction({
    name: 'create_contact',
    classification: 'WRITE',
    auth: odooAuth,
    displayName: 'Create or Update Contact',
    description: 'Updates the person with this exact name, or creates them.',
    audience: 'human',
    aiMetadata: { description: 'Upserts an individual contact (res.partner) in Odoo by name: it searches for a non-company partner with the same name, updating it if found or creating one otherwise. Use to add or refresh a person contact with phone, email, company name, and job title. Not idempotent in effect — the first call may create a record and matching is by exact name.', idempotent: false },
    propertyGroups: [
        { key: 'contact', display: 'section', label: 'Contact', icon: 'user', props: ['name', 'phone', 'email', 'company', 'title'] },
    ],
    props: {
        name: Property.ShortText({
            displayName: 'Name',
            placeholder: 'Jane Doe',
            required: true,
        }),
        phone: Property.ShortText({
            displayName: 'Phone',
            placeholder: '+1 555 0100',
            required: true,
            width: 'half',
        }),
        email: Property.ShortText({
            displayName: 'Email',
            placeholder: 'jane@example.com',
            required: true,
            width: 'half',
        }),
        company: Property.ShortText({
            displayName: 'Company Name',
            description: 'Saved as text, not linked to a company.',
            required: true,
            width: 'half',
        }),
        title: Property.ShortText({
            displayName: 'Job Title',
            required: true,
            width: 'half',
        }),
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
            const c = await odoo.saveContact({
                name: context.propsValue['name'],
                phone: context.propsValue['phone'],
                email: context.propsValue['email'],
                company: context.propsValue['company'],
                title: context.propsValue['title']
            });
            return `Contact ${c} created!`
        } catch (err) {
            return err
        }
    }
});

