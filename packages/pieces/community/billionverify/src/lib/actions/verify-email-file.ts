import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { billionverifyAuth } from '../auth';
import { billionverifyApi } from '../common/client';
import { flattenRecord } from '../common/output';
import { billionverifyProps } from '../common/props';

export const verifyEmailFileAction = createAction({
  auth: billionverifyAuth,
  name: 'verify_email_file',
  classification: 'WRITE',
  displayName: 'Verify Email File',
  description:
    'Upload a CSV, XLSX or TXT file of email addresses for verification in the background.',
  audience: 'both',
  aiMetadata: {
    description:
      'Uploads a CSV, XLSX or TXT file of email addresses and starts an asynchronous verification job, returning its task_id. Use for lists larger than 50 addresses; get the results with Get File Verification or the File Verification Completed trigger. Each call starts a new job and uses credits again, so do not retry blindly.',
    idempotent: false,
  },
  props: {
    file: Property.File({
      displayName: 'File',
      description:
        'A .csv, .xlsx or .txt file (one email per line for .txt). Enter a URL or pick a file from an earlier step.',
      required: true,
    }),
    emailColumn: Property.ShortText({
      displayName: 'Email Column',
      description:
        'The name of the column that holds the email addresses, e.g. email. Detected automatically when empty.',
      required: false,
    }),
    preserveOriginal: Property.Checkbox({
      displayName: 'Keep Original Columns',
      description:
        "Keep the file's original columns in the result file. Turn off to get only the email and verification columns.",
      required: false,
      defaultValue: true,
    }),
    checkSmtp: billionverifyProps.checkSmtp,
  },
  async run(context) {
    const { file, emailColumn, preserveOriginal, checkSmtp } =
      context.propsValue;
    const form = new FormData();
    form.append(
      'file',
      new Blob([new Uint8Array(file.data)]),
      file.filename || `emails.${file.extension ?? 'csv'}`
    );
    if (emailColumn) {
      form.append('email_column', emailColumn);
    }
    if (typeof preserveOriginal === 'boolean') {
      form.append('preserve_original', String(preserveOriginal));
    }
    if (typeof checkSmtp === 'boolean') {
      form.append('check_smtp', String(checkSmtp));
    }
    const job = await billionverifyApi.send<Record<string, unknown>>({
      apiKey: context.auth.secret_text,
      method: HttpMethod.POST,
      path: '/v1/verify/file',
      body: form,
    });
    return flattenRecord(job);
  },
});
