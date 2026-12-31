import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { deftformAuth } from '../auth';
import { deftformApiCall, DeftformCommon } from '../common';

export const updateFormSettings = createAction({
    auth: deftformAuth,
    name: 'update_form_settings',
    classification: 'WRITE',
    displayName: 'Update Form Settings',
    description: 'Updates any combination of form settings via a single call — from title and status to integrations, SEO, and security.',
    audience: 'both',
    aiMetadata: { description: 'Update one form configuration in a single call, covering any subset of general info, after-submission behaviour, admin/respondent email, SEO, integration toggles (Slack, Discord, Google Sheets, HubSpot), security/CAPTCHA, layout, and submission numbering. Text, number and CAPTCHA fields left out keep their value, but every on/off setting left out is sent as off. No step returns the current on/off values, so ask the user for the value of each one before calling this; do not guess. Requires the form id. Idempotent: re-sending the same values leaves the form in the same state.', idempotent: true },
    propertyGroups: [
        {
            key: 'form_to_update',
            display: 'section',
            label: 'Form to update',
            icon: 'file',
            props: ['formId', 'generalHeader'],
        },
        {
            key: 'general',
            display: 'section',
            label: 'General',
            icon: 'type',
            props: ['name', 'description', 'isClosed', 'closedMessage'],
        },
        {
            key: 'after_submission',
            display: 'section',
            label: 'After submission',
            icon: 'reply',
            props: ['afterSubmissionHeader', 'afterMessage', 'afterRedirectUrl', 'afterRedirectDelay'],
        },
        {
            key: 'admin_email',
            display: 'section',
            label: 'Admin email',
            icon: 'inbox',
            props: ['adminEmailHeader', 'adminEmailSubject', 'adminEmailNote', 'adminEmailAttachPdf', 'includeResponseInEmail'],
        },
        {
            key: 'respondent_email',
            display: 'section',
            label: 'Respondent email',
            icon: 'send',
            props: ['afterMessageEmailSubject', 'afterMessageEmail', 'sendPdfToRespondent'],
        },
        {
            key: 'responses',
            display: 'section',
            label: 'Responses',
            icon: 'sliders',
            props: ['responsesLimit', 'numberHeader', 'numberPrefix', 'numberSuffix', 'aiSummaryEnabled'],
        },
        {
            key: 'display',
            display: 'section',
            label: 'Form page',
            icon: 'text',
            props: ['layoutHeader', 'showFormTitle', 'ctaLabel', 'ctaLabelContinue', 'showMultipageProgress'],
        },
        {
            key: 'seo',
            display: 'section',
            label: 'Search engines',
            icon: 'tag',
            props: ['seoHeader', 'seoTitle', 'seoDescription', 'seoAllowBots'],
        },
        {
            key: 'integrations',
            display: 'section',
            label: 'Integrations',
            icon: 'users',
            props: ['integrationsHeader', 'discordEnabled', 'slackEnabled', 'googleSheetsEnabled', 'hubspotEnabled'],
        },
        {
            key: 'security',
            display: 'section',
            label: 'Spam and privacy',
            icon: 'filter',
            props: ['securityHeader', 'captcha', 'captureLocation'],
        },
    ],
    props: {
        formId: DeftformCommon.formDropdown,

        generalHeader: Property.MarkDown({
            value: "Empty fields keep their current value. A switch left off turns that setting off in Deftform. To leave a setting as it is, click the switch's Dynamic value button and empty the box.",
            variant: MarkdownVariant.WARNING,
        }),
        name: Property.ShortText({
            displayName: 'Form Name',
            placeholder: 'Contact us',
            required: false,
        }),
        description: Property.LongText({
            displayName: 'Form Description',
            description: 'Shown on the public form page.',
            required: false,
        }),
        isClosed: Property.Checkbox({
            displayName: 'Close Form',
            description: 'On: the form stops taking responses. Off: it is open.',
            required: false,
        }),
        responsesLimit: Property.Number({
            displayName: 'Responses Limit',
            description: 'The most responses the form accepts, 1 or more.',
            required: false,
        }),

        afterSubmissionHeader: Property.MarkDown({
            value: 'What people see after they send the form.',
            variant: MarkdownVariant.BORDERLESS,
        }),
        afterMessage: Property.LongText({
            displayName: 'After-Submission Message',
            description: 'Shown on screen once the form is sent.',
            placeholder: 'Thank you! We will be in touch.',
            required: false,
        }),
        afterRedirectUrl: Property.ShortText({
            displayName: 'Redirect URL',
            description: 'Page to open after the form is sent.',
            placeholder: 'https://example.com/thank-you',
            required: false,
        }),
        afterRedirectDelay: Property.Number({
            displayName: 'Redirect Delay',
            description: 'Seconds to wait before the redirect, from 0 to 60.',
            required: false,
        }),
        ctaLabel: Property.ShortText({
            displayName: 'Submit Button Text',
            description: 'Text on the button that sends the form.',
            placeholder: 'Send message',
            required: false,
        }),
        ctaLabelContinue: Property.ShortText({
            displayName: 'Continue Button Text',
            description: 'Text on the button that moves to the next question or page.',
            placeholder: 'Next question',
            required: false,
        }),
        closedMessage: Property.LongText({
            displayName: 'Closed Form Message',
            description: 'Shown to people who open a closed form.',
            placeholder: 'This form is closed.',
            required: false,
        }),

        adminEmailHeader: Property.MarkDown({
            value: "Sent to the form's admins for each new response.",
            variant: MarkdownVariant.BORDERLESS,
        }),
        adminEmailSubject: Property.ShortText({
            displayName: 'Notification Email Subject',
            placeholder: 'New response',
            required: false,
        }),
        adminEmailNote: Property.LongText({
            displayName: 'Notification Email Note',
            description: 'Added to the top of the email.',
            required: false,
        }),
        adminEmailAttachPdf: Property.Checkbox({
            displayName: 'Attach Submission PDF',
            description: 'Attach the response as a PDF.',
            required: false,
        }),
        includeResponseInEmail: Property.Checkbox({
            displayName: 'Include Response in Email',
            description: 'Show the full response in the email body.',
            required: false,
        }),
        afterMessageEmail: Property.LongText({
            displayName: 'Confirmation Email Message',
            description: 'Used only if the form sends a confirmation email.',
            required: false,
        }),
        afterMessageEmailSubject: Property.ShortText({
            displayName: 'Confirmation Email Subject',
            placeholder: 'We received your response',
            required: false,
        }),

        seoHeader: Property.MarkDown({
            value: 'How the public form page appears in search results.',
            variant: MarkdownVariant.BORDERLESS,
        }),
        seoTitle: Property.ShortText({
            displayName: 'SEO Title',
            description: 'Page title in search results and the browser tab.',
            placeholder: 'Contact us',
            required: false,
        }),
        seoDescription: Property.ShortText({
            displayName: 'SEO Description',
            description: 'Short text under the title in search results.',
            required: false,
        }),
        seoAllowBots: Property.Checkbox({
            displayName: 'Allow Search Engines',
            description: 'Let search engines list the public form page.',
            required: false,
        }),

        integrationsHeader: Property.MarkDown({
            value: 'Connect each app in Deftform and add it to this form before you turn it on here.',
            variant: MarkdownVariant.BORDERLESS,
        }),
        discordEnabled: Property.Checkbox({
            displayName: 'Discord Notifications',
            description: 'Post each new response to your Discord channel.',
            required: false,
        }),
        slackEnabled: Property.Checkbox({
            displayName: 'Slack Notifications',
            description: 'Post each new response to your Slack channel.',
            required: false,
        }),
        googleSheetsEnabled: Property.Checkbox({
            displayName: 'Google Sheets Integration',
            description: 'Add each new response to Google Sheets.',
            required: false,
        }),
        hubspotEnabled: Property.Checkbox({
            displayName: 'HubSpot Integration',
            description: 'Add or update a HubSpot contact from each new response.',
            required: false,
        }),

        securityHeader: Property.MarkDown({
            value: 'Block spam and choose what is recorded about respondents.',
            variant: MarkdownVariant.BORDERLESS,
        }),
        captcha: Property.StaticDropdown({
            displayName: 'CAPTCHA',
            description: 'Spam check on the form. Turnstile needs your own keys in Deftform.',
            required: false,
            options: {
                placeholder: 'Keep current CAPTCHA',
                options: [
                    { label: 'ALTCHA', value: 'altcha' },
                    { label: 'Turnstile (Cloudflare)', value: 'turnstile' },
                    { label: 'reCAPTCHA', value: 'recaptcha' },
                    { label: 'None', value: 'none' },
                ],
            },
        }),
        captureLocation: Property.Checkbox({
            displayName: 'Capture Location',
            description: 'Record where people are, based on their IP address.',
            required: false,
        }),

        layoutHeader: Property.MarkDown({
            value: 'What the public form page shows.',
            variant: MarkdownVariant.BORDERLESS,
        }),
        showFormTitle: Property.Checkbox({
            displayName: 'Show Form Title',
            description: 'Show the title at the top of the form page.',
            required: false,
        }),
        showMultipageProgress: Property.Checkbox({
            displayName: 'Show Multi-Page Progress',
            description: 'Show a progress bar on forms with several pages.',
            required: false,
        }),
        aiSummaryEnabled: Property.Checkbox({
            displayName: 'AI Summary',
            description: "Show an AI summary on the form's dashboard.",
            required: false,
        }),
        sendPdfToRespondent: Property.Checkbox({
            displayName: 'Send PDF to Respondent',
            description: 'Attach the response as a PDF to the confirmation email.',
            required: false,
        }),

        numberHeader: Property.MarkDown({
            value: 'Deftform numbers each response. The prefix INV- gives INV-123.',
            variant: MarkdownVariant.BORDERLESS,
        }),
        numberPrefix: Property.ShortText({
            displayName: 'Number Prefix',
            placeholder: 'INV-',
            width: 'half',
            required: false,
        }),
        numberSuffix: Property.ShortText({
            displayName: 'Number Suffix',
            placeholder: '-A',
            width: 'half',
            required: false,
        }),
    },
    async run(context) {
        const body: any = {};

        if (context.propsValue.name !== undefined) body.name = context.propsValue.name;
        if (context.propsValue.description !== undefined) body.description = context.propsValue.description;
        if (context.propsValue.isClosed !== undefined) body.is_closed = context.propsValue.isClosed;
        if (context.propsValue.responsesLimit !== undefined) body.responses_limit = context.propsValue.responsesLimit;
        if (context.propsValue.afterMessage !== undefined) body.after_message = context.propsValue.afterMessage;
        if (context.propsValue.afterRedirectUrl !== undefined) body.after_redirect_url = context.propsValue.afterRedirectUrl;
        if (context.propsValue.afterRedirectDelay !== undefined) body.after_redirect_delay = context.propsValue.afterRedirectDelay;
        if (context.propsValue.ctaLabel !== undefined) body.cta_label = context.propsValue.ctaLabel;
        if (context.propsValue.ctaLabelContinue !== undefined) body.cta_label_continue = context.propsValue.ctaLabelContinue;
        if (context.propsValue.closedMessage !== undefined) body.closed_message = context.propsValue.closedMessage;
        if (context.propsValue.adminEmailSubject !== undefined) body.admin_email_subject = context.propsValue.adminEmailSubject;
        if (context.propsValue.adminEmailNote !== undefined) body.admin_email_note = context.propsValue.adminEmailNote;
        if (context.propsValue.adminEmailAttachPdf !== undefined) body.admin_email_attach_pdf = context.propsValue.adminEmailAttachPdf;
        if (context.propsValue.includeResponseInEmail !== undefined) body.include_response_in_email = context.propsValue.includeResponseInEmail;
        if (context.propsValue.afterMessageEmail !== undefined) body.after_message_email = context.propsValue.afterMessageEmail;
        if (context.propsValue.afterMessageEmailSubject !== undefined) body.after_message_email_subject = context.propsValue.afterMessageEmailSubject;
        if (context.propsValue.seoTitle !== undefined) body.seo_title = context.propsValue.seoTitle;
        if (context.propsValue.seoDescription !== undefined) body.seo_description = context.propsValue.seoDescription;
        if (context.propsValue.seoAllowBots !== undefined) body.seo_allow_bots = context.propsValue.seoAllowBots;
        if (context.propsValue.discordEnabled !== undefined) body.discord_enabled = context.propsValue.discordEnabled;
        if (context.propsValue.slackEnabled !== undefined) body.slack_enabled = context.propsValue.slackEnabled;
        if (context.propsValue.googleSheetsEnabled !== undefined) body.google_sheets_enabled = context.propsValue.googleSheetsEnabled;
        if (context.propsValue.hubspotEnabled !== undefined) body.hubspot_enabled = context.propsValue.hubspotEnabled;
        if (context.propsValue.captcha) body.captcha = context.propsValue.captcha;
        if (context.propsValue.captureLocation !== undefined) body.capture_location = context.propsValue.captureLocation;
        if (context.propsValue.showFormTitle !== undefined) body.show_formtitle = context.propsValue.showFormTitle;
        if (context.propsValue.showMultipageProgress !== undefined) body.show_multipage_progress = context.propsValue.showMultipageProgress;
        if (context.propsValue.aiSummaryEnabled !== undefined) body.ai_summary_enabled = context.propsValue.aiSummaryEnabled;
        if (context.propsValue.sendPdfToRespondent !== undefined) body.send_pdf_to_respondent = context.propsValue.sendPdfToRespondent;
        if (context.propsValue.numberPrefix !== undefined) body.number_prefix = context.propsValue.numberPrefix;
        if (context.propsValue.numberSuffix !== undefined) body.number_suffix = context.propsValue.numberSuffix;

        const response = await deftformApiCall<{
            data?: {
                id?: string;
                name?: string;
                updated_at?: string;
            };
        }>({
            token: context.auth.secret_text,
            method: HttpMethod.POST,
            path: `/forms/${context.propsValue.formId}/settings`,
            body,
        });

        return {
            id: response.body.data?.id ?? null,
            name: response.body.data?.name ?? null,
            updated_at: response.body.data?.updated_at ?? null,
        };
    },
});
