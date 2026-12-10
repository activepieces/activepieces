import { HttpMethod } from '@activepieces/pieces-common';
import { Property, createAction } from '@activepieces/pieces-framework';
import { pdfCoAuth } from '../auth';
import { pdfCoClient } from '../common/client';
import { pdfCoJobs } from '../common/jobs';
import { PAPER_SIZES, PDF_CO_DEFAULTS, pdfCoProps } from '../common/props';
import { pdfCoOutputSchemas } from '../output-schemas';

export const convertHtmlToPdf = createAction({
    name: 'convert_html_to_pdf',
    classification: 'WRITE',
    displayName: 'Convert HTML to PDF',
    description: 'Convert HTML code into a downloadable PDF document.',
    audience: 'both',
    aiMetadata: {
        description:
            'Renders a block of HTML into a new PDF document, with optional paper size, orientation, margins, header/footer, and media-type controls. Use when an agent needs to turn HTML markup into a downloadable PDF. Each call generates a new output file and consumes credits, so it is not idempotent.',
        idempotent: false,
    },
    auth: pdfCoAuth,
    outputSchema: pdfCoOutputSchemas.legacyEdit,
    propertyGroups: [
        { key: 'content', display: 'section', label: 'Content', icon: 'code', props: ['html'] },
        {
            key: 'page',
            display: 'section',
            label: 'Page',
            icon: 'sliders',
            props: ['paperSize', 'orientation', 'customPaperSize', 'margins', 'printBackground', 'mediaType'],
        },
        { key: 'headerFooter', display: 'section', label: 'Header and Footer', icon: 'text', props: ['header', 'footer'] },
    ],
    props: {
        html: Property.LongText({
            displayName: 'HTML Content',
            description: 'The HTML to turn into a PDF.',
            required: true,
        }),
        paperSize: Property.StaticDropdown({
            displayName: 'Paper Size',
            description: 'Standard paper size. Empty: A4.',
            required: false,
            options: {
                disabled: false,
                options: PAPER_SIZES,
            },
        }),
        orientation: Property.StaticDropdown({
            displayName: 'Orientation',
            description: 'Empty: Portrait.',
            required: false,
            options: {
                disabled: false,
                options: [
                    { label: 'Portrait', value: 'Portrait' },
                    { label: 'Landscape', value: 'Landscape' },
                ],
            },
        }),
        customPaperSize: Property.ShortText({
            displayName: 'Custom Paper Size',
            description: 'Width and height with units. Overrides Paper Size.',
            placeholder: '8.5in 11in',
            required: false,
            width: 'half',
        }),
        margins: Property.ShortText({
            displayName: 'Margins',
            description: 'One value for all sides, or top right bottom left.',
            placeholder: '10mm',
            required: false,
            width: 'half',
        }),
        printBackground: Property.Checkbox({
            displayName: 'Print Background',
            description: 'Include background colors and images.',
            required: false,
            defaultValue: true,
        }),
        mediaType: Property.StaticDropdown({
            displayName: 'Media Type',
            description: 'CSS media type to emulate. Empty: print.',
            required: false,
            options: {
                disabled: false,
                options: [
                    { label: 'Print', value: 'print' },
                    { label: 'Screen', value: 'screen' },
                    { label: 'None', value: 'none' },
                ],
            },
        }),
        header: Property.LongText({
            displayName: 'Header HTML',
            description: 'HTML shown at the top of every page.',
            required: false,
        }),
        footer: Property.LongText({
            displayName: 'Footer HTML',
            description: 'HTML shown at the bottom of every page.',
            required: false,
        }),
        doNotWaitFullLoad: Property.Checkbox({
            displayName: 'Skip Full Page Load',
            description: 'Convert before every image and script has loaded. Faster.',
            required: false,
            advanced: true,
        }),
        profiles: Property.Json({
            displayName: 'Profiles',
            description: 'Extra PDF.co options as JSON.',
            required: false,
            advanced: true,
        }),
        name: Property.ShortText({
            displayName: 'Output File Name',
            description: 'Name for the result file. Empty: PDF.co picks one.',
            required: false,
            advanced: true,
        }),
        expiration: Property.Number({
            displayName: 'Link Expiration',
            description: 'Minutes the PDF.co result link stays valid. Default 60.',
            required: false,
            advanced: true,
        }),
        saveOutputFile: pdfCoProps.saveOutputFile({ defaultValue: PDF_CO_DEFAULTS.saveOutputFileOnExistingActions }),
    },
    async run({ auth, propsValue, files }) {
        const text = (value: unknown): string | undefined => (typeof value === 'string' && value !== '' ? value : undefined);
        const customPaperSize = text(propsValue.customPaperSize)?.trim();
        const orientation = text(propsValue.orientation);
        const mediaType = text(propsValue.mediaType);
        const profiles = pdfCoClient.serializeProfiles(propsValue.profiles);
        const requestBody: Record<string, unknown> = {
            html: propsValue.html,
            async: false,
            DoNotWaitFullLoad: propsValue.doNotWaitFullLoad,
            ...(text(propsValue.name) === undefined ? {} : { name: propsValue.name }),
            ...(text(propsValue.margins) === undefined ? {} : { margins: propsValue.margins }),
            ...(customPaperSize !== undefined && customPaperSize !== ''
                ? { paperSize: customPaperSize }
                : propsValue.paperSize === undefined
                  ? {}
                  : { paperSize: propsValue.paperSize }),
            ...(orientation === undefined ? {} : { orientation }),
            ...(propsValue.printBackground === undefined ? {} : { printBackground: propsValue.printBackground }),
            ...(mediaType === undefined ? {} : { mediaType }),
            ...(text(propsValue.header) === undefined ? {} : { header: propsValue.header }),
            ...(text(propsValue.footer) === undefined ? {} : { footer: propsValue.footer }),
            ...(propsValue.expiration === undefined ? {} : { expiration: propsValue.expiration }),
            ...(profiles === undefined ? {} : { profiles }),
        };
        const body = pdfCoClient.readRecord(
            await pdfCoClient.request<unknown>({
                apiKey: pdfCoClient.apiKeyOf(auth),
                method: HttpMethod.POST,
                path: '/v1/pdf/convert/from/html',
                body: requestBody,
            }),
        );
        return pdfCoJobs.legacyEditOutput({ body, files, saveOutputFile: propsValue.saveOutputFile, fileName: propsValue.name });
    },
});
