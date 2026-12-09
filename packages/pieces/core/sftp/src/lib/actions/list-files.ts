import { sftpAuth } from '../auth';
import { endClient, getClient, getProtocolBackwardCompatibility } from '../common';
import { Property, createAction } from '@activepieces/pieces-framework';
import Client from 'ssh2-sftp-client';
import { Client as FTPClient, FileType, FTPError } from 'basic-ftp';
import { getSftpError } from './common';
import { listFolderContentsActionOutputSchema } from '../output-schemas';

async function listSFTP(client: Client, directoryPath: string) {
  const contents = await client.list(directoryPath);
  await client.end();
  return contents;
}

async function listFTP(client: FTPClient, directoryPath: string) {
  const contents = await client.list(directoryPath);
  return contents.map(item => ({
    type: item.type === FileType.Directory ? 'd' : '-',
    name: item.name,
    size: item.size,
    modifyTime: item.modifiedAt,
    accessTime: item.modifiedAt,  // FTP doesn't provide access time
    rights: {
      user: item.permissions || '',
      group: '',
      other: ''
    },
    owner: '',
    group: ''
  }));
}

export const listFolderContentsAction = createAction({
  audience: 'both',
  auth: sftpAuth,
  name: 'listFolderContents',
  classification: 'SEARCH',
  displayName: 'List Folder Contents',
  description: 'Lists the contents of a given folder.',
  aiMetadata: { description: 'Lists the immediate entries of one directory on the connected FTP, FTPS or SFTP server. Use it to discover paths before reading, renaming or deleting, and to walk a tree one level at a time; it is not recursive and offers no filtering or search. Requires the directory path (e.g. ./myfolder); read-only and idempotent.', idempotent: true },
  props: {
    directoryPath: Property.ShortText({
      displayName: 'Folder Path',
      required: true,
      description: 'The folder to list. Subfolders are not opened.',
      placeholder: './reports',
    }),
  },
  outputSchema: listFolderContentsActionOutputSchema,
  async run(context) {
    const client = await getClient(context.auth.props);
    const directoryPath = context.propsValue.directoryPath;
    const protocolBackwardCompatibility = await getProtocolBackwardCompatibility(context.auth.props.protocol);
    try {
      let contents;
      switch (protocolBackwardCompatibility) {
        case 'ftps':
        case 'ftp':
          contents = await listFTP(client as FTPClient, directoryPath);
          break;
        default:
        case 'sftp':
          contents = await listSFTP(client as Client, directoryPath);
          break;
      }

      return {
        status: 'success',
        contents: contents,
      };
    } 
    catch (err) {
      if (err instanceof FTPError) {
        console.error(getSftpError(err.code));
        return {
          status: 'error',
          content: null,
          error: getSftpError(err.code),
        };
      } else {
        return {
          status: 'error',
          content: null,
          error: err
        }
      }
    } finally {
      await endClient(client, context.auth.props.protocol);
    }
  },
});
