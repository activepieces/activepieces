import { HttpMethod } from '@activepieces/pieces-common';
import { DropdownOption, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { pdfCoAuth } from '../auth';
import { pdfCoClient, PDF_CO_BASE_URL } from './client';

function saveOutputFileProp({ defaultValue }: { defaultValue: boolean }) {
	return Property.Checkbox({
		displayName: 'Save Result as File',
		description: 'Keep a copy in this flow, since PDF.co links expire. Up to 100 MB.',
		required: false,
		defaultValue,
	});
}

function sourceUrlProp({ displayName = 'Source File URL', description, placeholder = 'https://example.com/file.pdf' }: { displayName?: string; description?: string; placeholder?: string } = {}) {
	return Property.ShortText({
		displayName,
		description: description ?? 'Public link to the file, e.g. on Google Drive, Dropbox or S3.',
		placeholder,
		required: false,
	});
}

function sourceFileProp({ displayName = 'Source File', description }: { displayName?: string; description?: string } = {}) {
	return Property.File({
		displayName,
		description: description ?? 'A file from an earlier step. Uploading it costs 7 extra credits.',
		required: false,
	});
}

function sourceInfoProp() {
	return Property.MarkDown({
		value: 'Fill in one of the two: a public link or a file from an earlier step.',
		variant: MarkdownVariant.INFO,
	});
}

function pagesProp({ base, description }: { base: 0 | 1; description?: string }) {
	return Property.ShortText({
		displayName: 'Pages',
		description:
			description ?? `Comma-separated; first page is ${base}, "!0" is the last. Empty: all pages.`,
		placeholder: base === 0 ? '0,2,5-10' : '1,3,5-10',
		required: false,
	});
}

function outputProps({ background = true }: { background?: boolean } = {}) {
	return {
		outputName: Property.ShortText({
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
		...(background ? { runInBackground: runInBackgroundProp() } : {}),
		saveOutputFile: saveOutputFileProp({ defaultValue: PDF_CO_DEFAULTS.saveOutputFileOnNewActions }),
	};
}

function runInBackgroundProp() {
	return Property.Checkbox({
		displayName: 'Run in Background',
		description: 'Checks the job for up to 4 min, 2 credits per check. If unfinished, returns a Job ID for Check Job Status.',
		required: false,
		defaultValue: false,
		advanced: true,
	});
}

function passwordProps() {
	return {
		pdfPassword: Property.ShortText({
			displayName: 'Source PDF Password',
			description: 'Password to open the source PDF, if it is protected.',
			required: false,
			advanced: true,
		}),
	};
}

function httpAuthProps() {
	return {
		httpUsername: Property.ShortText({
			displayName: 'HTTP Username',
			description: 'Only if the source link needs HTTP basic auth.',
			required: false,
			advanced: true,
		}),
		httpPassword: Property.ShortText({
			displayName: 'HTTP Password',
			description: 'Only if the source link needs HTTP basic auth.',
			required: false,
			advanced: true,
		}),
	};
}

function inlineReadProps() {
	return { ...passwordProps(), ...httpAuthProps() };
}

function templateDropdown({ kind, required }: { kind: 'html' | 'documentParser'; required: boolean }) {
	return Property.Dropdown({
		auth: pdfCoAuth,
		displayName: 'Template',
		description:
			kind === 'html'
				? 'From app.pdf.co > HTML to PDF Templates. Listing costs 2 credits.'
				: 'From app.pdf.co > Document Parser. Listing costs 2 credits.',
		required,
		refreshers: [],
		options: async ({ auth }) => {
			if (auth === undefined) {
				return { disabled: true, options: [], placeholder: 'Connect your PDF.co account first.' };
			}
			try {
				const { templates } = await listTemplates({ apiKey: pdfCoClient.apiKeyOf(auth), kind });
				return {
					disabled: false,
					options: templates.map((template) => ({
						label: `${template.title} (${template.type}, #${template.id})`,
						value: String(template.id),
					})),
				};
			} catch (error) {
				return {
					disabled: true,
					options: [],
					placeholder: error instanceof Error ? error.message : 'Could not load templates.',
				};
			}
		},
	});
}

async function listTemplates({ apiKey, kind }: { apiKey: string; kind: 'html' | 'documentParser' }): Promise<TemplateList> {
	const body = await pdfCoClient.request<unknown>({
		apiKey,
		method: HttpMethod.GET,
		path: kind === 'html' ? '/v1/templates/html' : '/v1/pdf/documentparser/templates',
	});
	const record = pdfCoClient.readRecord(body);
	const raw = record['templates'];
	const templates = (Array.isArray(raw) ? raw : []).map((item) => {
		const template = pdfCoClient.readRecord(item);
		return {
			id: typeof template['id'] === 'number' || typeof template['id'] === 'string' ? template['id'] : '',
			title: typeof template['title'] === 'string' ? template['title'] : 'Untitled',
			type: typeof template['type'] === 'string' ? template['type'] : '',
			description: typeof template['description'] === 'string' ? template['description'] : '',
			sample_data: typeof template['test_json'] === 'string' ? template['test_json'] : undefined,
			updated_at: typeof template['updated_at'] === 'string' ? template['updated_at'] : undefined,
		};
	});
	return {
		templates,
		credits_used: typeof record['credits'] === 'number' ? record['credits'] : undefined,
		remaining_credits: typeof record['remainingCredits'] === 'number' ? record['remainingCredits'] : undefined,
	};
}

function pageLayoutProps() {
	return {
		paperSize: Property.StaticDropdown({
			displayName: 'Paper Size',
			description: 'Standard paper size. Empty: A4.',
			required: false,
			options: { disabled: false, options: PAPER_SIZES },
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
			width: 'half',
			required: false,
		}),
		margins: Property.ShortText({
			displayName: 'Margins',
			description: 'One value for all sides, or top right bottom left.',
			placeholder: '10mm',
			width: 'half',
			required: false,
		}),
		printBackground: Property.Checkbox({
			displayName: 'Print Background',
			description: 'Include background colors and images.',
			required: false,
			defaultValue: true,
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
	};
}

function pageLayoutBody(values: PageLayoutValues): Record<string, unknown> {
	const custom = typeof values.customPaperSize === 'string' ? values.customPaperSize.trim() : '';
	const paper = custom !== '' ? custom : typeof values.paperSize === 'string' ? values.paperSize : '';
	const orientation = typeof values.orientation === 'string' ? values.orientation : '';
	if (orientation !== '' && orientation !== 'Portrait' && orientation !== 'Landscape') {
		throw new Error('Orientation must be Portrait or Landscape.');
	}
	const text = (value: unknown): string | undefined => (typeof value === 'string' && value.trim() !== '' ? value : undefined);
	const margins = text(values.margins);
	const header = text(values.header);
	const footer = text(values.footer);
	return {
		...(paper === '' ? {} : { paperSize: paper }),
		...(orientation === '' ? {} : { orientation }),
		...(margins === undefined ? {} : { margins: margins.trim() }),
		...(typeof values.printBackground === 'boolean' ? { printBackground: values.printBackground } : {}),
		...(header === undefined ? {} : { header }),
		...(footer === undefined ? {} : { footer }),
	};
}

export const commonProps = {
	fileName: Property.ShortText({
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
	pdfPassword: Property.ShortText({
		displayName: 'Source PDF Password',
		description: 'Password to open the source PDF, if it is protected.',
		required: false,
		advanced: true,
	}),
	httpUsername: Property.ShortText({
		displayName: 'HTTP Username',
		description: 'Only if the source link needs HTTP basic auth.',
		required: false,
		advanced: true,
	}),
	httpPassword: Property.ShortText({
		displayName: 'HTTP Password',
		description: 'Only if the source link needs HTTP basic auth.',
		required: false,
		advanced: true,
	}),
};

export const pdfCoProps = {
	saveOutputFile: saveOutputFileProp,
	sourceUrl: sourceUrlProp,
	sourceFile: sourceFileProp,
	sourceInfo: sourceInfoProp,
	pages: pagesProp,
	output: outputProps,
	password: passwordProps,
	httpAuth: httpAuthProps,
	inlineRead: inlineReadProps,
	runInBackground: runInBackgroundProp,
	templateDropdown,
	listTemplates,
	pageLayout: pageLayoutProps,
	pageLayoutBody,
};

export const PAPER_SIZES = [
	{ label: 'A4', value: 'A4' },
	{ label: 'Letter', value: 'Letter' },
	{ label: 'Legal', value: 'Legal' },
	{ label: 'Tabloid', value: 'Tabloid' },
	{ label: 'Ledger', value: 'Ledger' },
	{ label: 'A0', value: 'A0' },
	{ label: 'A1', value: 'A1' },
	{ label: 'A2', value: 'A2' },
	{ label: 'A3', value: 'A3' },
	{ label: 'A5', value: 'A5' },
	{ label: 'A6', value: 'A6' },
];

export const BARCODE_TYPES: DropdownOption<string>[] = [
	{ label: 'QR Code', value: 'QRCode' },
	{ label: 'DataMatrix', value: 'DataMatrix' },
	{ label: 'Code 128', value: 'Code128' },
	{ label: 'Code 39', value: 'Code39' },
	{ label: 'PDF417', value: 'PDF417' },
	{ label: 'EAN-13', value: 'EAN13' },
	{ label: 'UPC-A', value: 'UPCA' },
];

export const PDF_CO_DEFAULTS = {
	saveOutputFileOnNewActions: true,
	saveOutputFileOnExistingActions: false,
};

export const BASE_URL = PDF_CO_BASE_URL;

export type TemplateSummary = {
	id: number | string;
	title: string;
	type: string;
	description: string;
	sample_data?: string;
	updated_at?: string;
};

export type TemplateList = {
	templates: TemplateSummary[];
	credits_used?: number;
	remaining_credits?: number;
};

export type PageLayoutValues = {
	paperSize?: unknown;
	customPaperSize?: unknown;
	orientation?: unknown;
	margins?: unknown;
	printBackground?: unknown;
	header?: unknown;
	footer?: unknown;
};
