import { DropdownOption, DropdownState, isNil, Property } from '@activepieces/pieces-framework';
import { googleDocsAuth } from '../auth';
import { googleDocsClient } from './client';
import { googleDocsUtils } from './utils';
import type { drive_v3, GoogleDocsAuthValue } from './types';

function folderId<R extends boolean>({
	required,
	displayName = 'Folder',
	description = 'Leave empty to include all of Drive.',
}: PropParams<R>) {
	return Property.Dropdown({
		displayName,
		description,
		refreshers: [],
		refreshOnSearch: true,
		auth: googleDocsAuth,
		required,
		options: async ({ auth }, { searchValue }) => {
			if (!auth) {
				return disabledOptions({ placeholder: 'Connect your account first' });
			}
			return await listFileOptions({
				auth,
				searchValue,
				mimeType: 'application/vnd.google-apps.folder',
				noun: 'folders',
			});
		},
	});
}

function documentId<R extends boolean>({ required, displayName = 'Document', description }: PropParams<R>) {
	return Property.Dropdown({
		displayName,
		description,
		auth: googleDocsAuth,
		required,
		refreshers: [],
		refreshOnSearch: true,
		options: async ({ auth }, { searchValue }) => {
			if (!auth) {
				return disabledOptions({ placeholder: 'Connect your account first' });
			}
			return await listFileOptions({
				auth,
				searchValue,
				mimeType: 'application/vnd.google-apps.document',
				noun: 'documents',
			});
		},
	});
}

async function listFileOptions({
	auth,
	searchValue,
	mimeType,
	noun,
}: {
	auth: GoogleDocsAuthValue;
	searchValue: string | undefined;
	mimeType: string;
	noun: string;
}): Promise<DropdownState<string>> {
	const { drive } = await googleDocsClient.create({ auth });

	const trimmedSearchValue = searchValue?.trim() ?? '';
	const q = [`mimeType='${mimeType}'`, 'trashed = false'];

	if (trimmedSearchValue.length > 0) {
		q.push(`name contains '${googleDocsUtils.escapeDriveQueryLiteral(trimmedSearchValue)}'`);
	}

	const response = await drive.files.list({
		q: q.join(' and '),
		pageSize: DROPDOWN_PAGE_SIZE,
		orderBy: 'createdTime desc',
		fields: 'nextPageToken, files(id, name)',
		supportsAllDrives: true,
		includeItemsFromAllDrives: true,
		corpora: 'allDrives',
	});

	const fileList: drive_v3.Schema$FileList = response.data;

	const options: DropdownOption<string>[] = (fileList.files ?? []).flatMap((file) =>
		isNil(file.id) || isNil(file.name) ? [] : [{ label: file.name, value: file.id }],
	);

	return {
		disabled: false,
		placeholder: isNil(fileList.nextPageToken)
			? undefined
			: `Showing the first ${options.length} ${noun}. Type to narrow the list.`,
		options,
	};
}

function disabledOptions({ placeholder }: { placeholder: string }): DropdownState<never> {
	return { disabled: true, options: [], placeholder };
}

export const googleDocsProps = { folderId, documentId };

const DROPDOWN_PAGE_SIZE = 1000;

export type PropParams<R extends boolean> = { required: R; displayName?: string; description?: string };
