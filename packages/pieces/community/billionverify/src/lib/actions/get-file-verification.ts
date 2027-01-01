import { httpClient, HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { billionverifyAuth } from '../auth';
import { billionverifyApi, FileJob } from '../common/client';
import { flattenRecord } from '../common/output';
import { billionverifyProps, RESULT_STATUS_OPTIONS } from '../common/props';

const FINISHED_STATUSES = ['completed', 'completed_with_warning'];
const MAX_WAIT_SECONDS = 90;

export const getFileVerificationAction = createAction({
  auth: billionverifyAuth,
  name: 'get_file_verification',
  classification: 'READ',
  displayName: 'Get File Verification',
  description:
    'Get the status and counts of a file verification job, and optionally its result file.',
  audience: 'both',
  aiMetadata: {
    description:
      'Gets the status, progress and per-status counts of a file verification job started with Verify Email File, optionally waiting up to 90 seconds for it to finish. Can also return the result file, filtered to chosen statuses, once the job has finished. Read-only; safe to retry.',
    idempotent: true,
  },
  props: {
    jobId: billionverifyProps.fileJob,
    waitSeconds: Property.Number({
      displayName: 'Wait Seconds',
      description: `Wait up to this many seconds (0 to ${MAX_WAIT_SECONDS}) for the job to finish before returning its status. Leave empty to return right away.`,
      required: false,
    }),
    includeResultFile: Property.Checkbox({
      displayName: 'Include Result File',
      description:
        'Once the job has finished, add the result file to the output so later steps can use it.',
      required: false,
      defaultValue: false,
    }),
    resultStatuses: Property.StaticMultiSelectDropdown({
      displayName: 'Result Statuses',
      description:
        'Only include rows with these statuses in the result file, e.g. Valid and Catch-all. Leave empty for the full file. Used only when Include Result File is on.',
      required: false,
      options: { options: RESULT_STATUS_OPTIONS },
    }),
    fileName: Property.ShortText({
      displayName: 'Result File Name',
      description:
        'The name for the result file, e.g. clean-list.csv. Defaults to billionverify-<job ID>.csv.',
      required: false,
    }),
  },
  async run(context) {
    const { jobId, waitSeconds, includeResultFile, resultStatuses, fileName } =
      context.propsValue;
    const apiKey = context.auth.secret_text;
    if (!jobId || jobId.trim().length === 0) {
      throw new Error('Choose a file verification job.');
    }
    const timeout =
      waitSeconds === undefined || waitSeconds === null
        ? undefined
        : Math.min(MAX_WAIT_SECONDS, Math.max(0, Math.floor(waitSeconds)));
    const job = await billionverifyApi.send<FileJob>({
      apiKey,
      method: HttpMethod.GET,
      path: `/v1/verify/file/${encodeURIComponent(jobId.trim())}`,
      queryParams: timeout === undefined ? undefined : { timeout: String(timeout) },
    });
    const output = flattenRecord(job);
    if (!includeResultFile) {
      return output;
    }

    const name = job.file_name || job.task_id;
    if (
      !FINISHED_STATUSES.includes(job.status) ||
      job.result_download_available === false
    ) {
      throw new Error(
        `The results of ${name} cannot be downloaded yet: the job is ${job.status}${
          job.result_download_unavailable_reason
            ? ` (${job.result_download_unavailable_reason})`
            : ''
        }.`
      );
    }

    let data: Buffer;
    let extension = 'csv';
    if (resultStatuses && resultStatuses.length > 0) {
      data = await billionverifyApi.downloadFilteredResults({
        apiKey,
        jobId: jobId.trim(),
        statuses: resultStatuses,
      });
    } else {
      if (!job.direct_download_url) {
        throw new Error(
          'The full result file has no download link. Choose Result Statuses to download the results through the API instead.'
        );
      }
      // The direct link is pre-signed, so it is fetched without the API key.
      const response = await httpClient.sendRequest<Buffer>({
        method: HttpMethod.GET,
        url: job.direct_download_url,
        responseType: 'arraybuffer',
      });
      data = response.body;
      const match = new URL(job.direct_download_url).pathname.match(/\.([a-z0-9]+)$/i);
      extension = match ? match[1].toLowerCase() : 'csv';
    }

    const resultFile = await context.files.write({
      fileName: fileName || `billionverify-${job.task_id}.${extension}`,
      data,
    });
    return { ...output, result_file: resultFile };
  },
});
