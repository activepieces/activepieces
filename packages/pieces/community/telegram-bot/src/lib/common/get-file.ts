import { HttpMethod, httpClient } from '@activepieces/pieces-common';
import {
  AppConnectionValueForAuthProperty,
  FilesService,
} from '@activepieces/pieces-framework';
import { telegramCommons } from '.';
import { telegramBotAuth } from '../..';

export async function getTelegramFile({ auth, fileId, download, files }: GetTelegramFileParams) {
  const fileInfoResponse = await httpClient.sendRequest<TelegramGetFileResponse>({
    method: HttpMethod.POST,
    url: telegramCommons.getApiUrl(auth, 'getFile'),
    body: {
      file_id: fileId,
    },
  });

  if (!fileInfoResponse.body.ok) {
    throw new Error(`Failed to get file info: ${JSON.stringify(fileInfoResponse.body)}`);
  }

  const fileInfo = fileInfoResponse.body.result;
  if (!download || !fileInfo.file_path) {
    return { file_info: fileInfo };
  }

  const contentResponse = await httpClient.sendRequest<ArrayBuffer>({
    method: HttpMethod.GET,
    url: telegramCommons.buildFileUrl({
      botToken: auth.secret_text,
      filePath: fileInfo.file_path,
    }),
    responseType: 'arraybuffer',
  });
  const content = Buffer.from(contentResponse.body);

  return {
    file_info: fileInfo,
    file: await files.write({
      fileName: fileInfo.file_path.split('/').pop() || 'file',
      data: content,
    }),
    file_content_base64: content.toString('base64'),
  };
}

type TelegramFileInfo = {
  file_id: string;
  file_unique_id: string;
  file_size?: number;
  file_path?: string;
};

type TelegramGetFileResponse = {
  ok: boolean;
  result: TelegramFileInfo;
};

type GetTelegramFileParams = {
  auth: AppConnectionValueForAuthProperty<typeof telegramBotAuth>;
  fileId: string;
  download: boolean | undefined;
  files: FilesService;
};
