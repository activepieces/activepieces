import { FilesService } from '@activepieces/pieces-framework';

export async function writeFileResult({
	files,
	data,
	fileName,
}: {
	files: FilesService;
	data: Buffer;
	fileName: string;
}): Promise<{ file: string; file_name: string; size_bytes: number }> {
	const file = await files.write({ fileName, data });
	return { file, file_name: fileName, size_bytes: data.byteLength };
}
