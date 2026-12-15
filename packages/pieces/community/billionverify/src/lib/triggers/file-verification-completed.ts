import { HttpMethod } from '@activepieces/pieces-common';
import { createTrigger, TriggerStrategy } from '@activepieces/pieces-framework';
import { billionverifyAuth } from '../auth';
import { billionverifyApi, FileJob, FileJobList } from '../common/client';
import { billionverifyWebhook, toEventRecord } from '../common/webhook';

const EVENT = 'file.completed';

// Listed jobs use the same field names as the webhook `data` object.
function jobToEvent(job: FileJob) {
  return toEventRecord({
    event: EVENT,
    timestamp: job.completed_at,
    data: {
      job_id: job.task_id,
      status: job.status,
      file_name: job.file_name,
      total_emails: job.total_emails,
      valid_emails: job.valid_emails,
      invalid_emails: job.invalid_emails,
      role_emails: job.role_emails,
      catchall_emails: job.catchall_emails,
      unknown_emails: job.unknown_emails,
      disposable_emails: job.disposable_emails,
      credits_used: job.credits_used,
      download_url: job.download_url,
      direct_download_url: job.direct_download_url,
      direct_download_expires_at: job.direct_download_expires_at,
    },
  });
}

export const fileVerificationCompletedTrigger = createTrigger({
  auth: billionverifyAuth,
  name: 'file_verification_completed',
  classification: 'READ',
  displayName: 'File Verification Completed',
  description:
    'Triggers when a file verification job finishes (completed or completed with warnings).',
  aiMetadata: {
    description:
      'Fires once each time a file verification job finishes, with the job ID, file name, per-status counts and result download links. Use Get File Verification to fetch the result file.',
  },
  props: {},
  sampleData: {
    event: EVENT,
    event_timestamp: '2026-02-04T10:32:05Z',
    job_id: '7143874e-21c5-43c1-96f3-2b52ea41ae6a',
    status: 'completed',
    file_name: 'emails.csv',
    total_emails: 1000,
    valid_emails: 850,
    invalid_emails: 100,
    role_emails: 15,
    catchall_emails: 5,
    unknown_emails: 30,
    disposable_emails: 0,
    disposable_charged_emails: 0,
    credits_used: 970,
    process_time_seconds: 125,
    download_url:
      'https://api.billionverify.com/v1/verify/file/7143874e-21c5-43c1-96f3-2b52ea41ae6a/results',
    direct_download_url:
      'https://download.example.com/results_7143874e.csv?signature=...',
    direct_download_expires_at: '2026-02-04T11:32:05Z',
  },
  type: TriggerStrategy.WEBHOOK,
  async onEnable(context) {
    await billionverifyWebhook.enable({
      store: context.store,
      apiKey: context.auth.secret_text,
      url: context.webhookUrl,
      event: EVENT,
    });
  },
  async onDisable(context) {
    await billionverifyWebhook.disable({
      store: context.store,
      apiKey: context.auth.secret_text,
    });
  },
  async test(context) {
    const pages = await Promise.all(
      ['completed', 'completed_with_warning'].map((status) =>
        billionverifyApi.send<FileJobList>({
          apiKey: context.auth.secret_text,
          method: HttpMethod.GET,
          path: '/v1/verify/file',
          queryParams: { status, limit: '5' },
        })
      )
    );
    return pages
      .flatMap((page) => page.items ?? [])
      .sort((a, b) => String(b.completed_at).localeCompare(String(a.completed_at)))
      .slice(0, 5)
      .map(jobToEvent);
  },
  async run(context) {
    return billionverifyWebhook.parseDelivery({
      store: context.store,
      request: context.payload,
      event: EVENT,
    });
  },
});
