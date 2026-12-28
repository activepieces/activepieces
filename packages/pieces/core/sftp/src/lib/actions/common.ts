import { Client as FTPClient, FTPError } from 'basic-ftp';
import { Readable } from 'stream';

export function getFtpError(err: FTPError): FtpErrorDetails {
    return { code: err.code, error: err.message };
}

export async function uploadToFtpPath({ client, filePath, body }: { client: FTPClient; filePath: string; body: Readable }): Promise<void> {
    const lastSlash = filePath.lastIndexOf('/');
    if (lastSlash <= 0) {
        await client.uploadFrom(body, filePath);
        return;
    }
    await client.ensureDir(filePath.substring(0, lastSlash));
    await client.uploadFrom(body, filePath.substring(lastSlash + 1));
}

type FtpErrorDetails = {
    code: number;
    error: string;
};
