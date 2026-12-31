import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { tarventAuth } from '../auth';
import { tarventCommon } from '../common';
import { TarventApiError, TarventCredentials, tarventTransport } from '../common/transport';
import { tarventOutputSchemas } from '../output-schemas';

export const createTransaction = createAction({
  auth: tarventAuth,
  name: 'tarvent_create_transaction',
  classification: 'WRITE',
  displayName: 'Send Transactional Email',
  description: 'Sends a transactional email. Uses Tarvent email API credits.',
  audience: 'human',
  aiMetadata: {
    description:
      'Sends one transactional email through Tarvent, optionally ignoring the account suppression filters. Human-only; agents use the AI variant, which always respects suppression filters. Not idempotent: every call sends another email.',
    idempotent: false,
  },
  outputSchema: tarventOutputSchemas.transactionSent,
  propertyGroups: [
    { key: 'sender', display: 'section', label: 'Sender', icon: 'send', props: ['fromEmail', 'fromName', 'replyToEmail', 'replyToName'] },
    { key: 'recipients', display: 'section', label: 'Recipients', icon: 'users', props: ['toEmail', 'ccEmail', 'bccEmail'] },
    { key: 'message', display: 'section', label: 'Message', icon: 'text', props: ['subject', 'content_note', 'templateId', 'mimeType', 'content', 'variables'] },
  ],
  props: {
    fromEmail: Property.ShortText({
      displayName: 'From Email',
      required: true,
      width: 'half',
    }),
    fromName: Property.ShortText({
      displayName: 'From Name',
      required: false,
      width: 'half',
    }),
    replyToEmail: Property.ShortText({
      displayName: 'Reply-To Email',
      required: true,
      width: 'half',
    }),
    replyToName: Property.ShortText({
      displayName: 'Reply-To Name',
      required: false,
      width: 'half',
    }),
    toEmail: Property.ShortText({
      displayName: 'To Email',
      required: true,
    }),
    ccEmail: Property.Array({
      displayName: 'CC',
      description: 'Extra recipients who get a copy.',
      properties: {
        email: Property.ShortText({
          displayName: 'Email',
          required: false,
        })
      },
      required: false,
      defaultValue: [],
    }),
    bccEmail: Property.Array({
      displayName: 'BCC',
      description: 'Hidden recipients who get a copy.',
      properties: {
        email: Property.ShortText({
          displayName: 'Email',
          required: false,
        })
      },
      required: false,
      defaultValue: [],
    }),
    subject: Property.ShortText({
      displayName: 'Subject',
      required: true,
    }),
    content_note: Property.MarkDown({
      value: 'Pick a template, or write the content and choose its type. A template overrides both.',
      variant: MarkdownVariant.INFO,
    }),
    templateId: tarventCommon.templateId(false, ''),
    mimeType: Property.StaticDropdown({
      displayName: 'Content Type',
      description: 'Needed when no template is chosen.',
      required: false,
      options: {
        options: [
          {
            label: 'HTML',

            value: 'HTML',
          },
          {
            label: 'Plain text',
            value: 'TEXT',
          },
        ],
      }
    }),
    content: Property.LongText({
      displayName: 'Content',
      description: 'Use [[Tx.VariableData.Name]] to insert a variable.',
      required: false,
    }),
    variables: Property.Object({
      displayName: 'Variables',
      description: 'Names keep only letters and numbers.',
      required: false,
    }),
    groupName: { ...tarventCommon.txGroupName(false, 'Used for reporting. Pick one or enter a new name.'), advanced: true },
    ignoreSuppressCheck: Property.StaticDropdown({
      displayName: 'Ignore Suppression Filters',
      description: 'Send even to addresses on a suppression list.',
      required: false,
      advanced: true,
      options: {
        options: [
          {
            label: 'Ignore',

            value: 'true',
          },
          {
            label: 'Do not ignore',
            value: 'false',
          },
        ],
      },
      defaultValue: 'false'
    })
  },
  async run(context) {
    return sendTransaction({ auth: context.auth.props, p: context.propsValue, ignoreSuppressCheck: String(context.propsValue.ignoreSuppressCheck) === 'true' });
  },
});

export const createTransactionAi = createAction({
  auth: tarventAuth,
  name: 'tarvent_create_transaction_ai',
  classification: 'WRITE',
  displayName: 'Send A Transactional Email (AI)',
  description: 'Sends a transactional email that always respects your suppression filters. Uses Tarvent email API credits (a paid add-on).',
  audience: 'ai',
  aiMetadata: {
    description: 'Sends one transactional email through Tarvent to one TO recipient (with optional CC/BCC), using either an existing template ID or inline HTML/plain-text content with merge variables. Use for individual triggered messages such as receipts or confirmations, never for bulk marketing. Requires the paid Transactional Email API add-on and uses credits. Always respects the account suppression filters. Fails if Tarvent rejects the TO recipient; CC/BCC rejections are reported per recipient in the output. Not idempotent: every call sends another email.',
    idempotent: false,
  },
  outputSchema: tarventOutputSchemas.transactionSent,
  props: agentProps(),
  async run(context) {
    return sendTransaction({ auth: context.auth.props, p: context.propsValue, ignoreSuppressCheck: false });
  },
});


function agentProps() {
  const { ignoreSuppressCheck: _ignoreSuppressCheck, groupName: _groupName, templateId: _templateId, content_note: _contentNote, ...rest } = createTransaction.props;
  return {
    ...rest,
    fromEmail: { ...rest.fromEmail, description: 'Sender email address.' },
    fromName: { ...rest.fromName, description: 'Name the recipient sees.' },
    replyToEmail: { ...rest.replyToEmail, description: 'Where replies go.' },
    replyToName: { ...rest.replyToName, description: 'Name shown on replies.' },
    groupName: Property.ShortText({ displayName: 'Transaction group name', description: 'Optional reporting group name.', required: false }),
    templateId: Property.ShortText({ displayName: 'Template ID', description: 'Tarvent template ID. Leave empty to send Content instead.', required: false }),
  };
}

async function sendTransaction({ auth, p, ignoreSuppressCheck }: { auth: TarventCredentials; p: TransactionInput; ignoreSuppressCheck: boolean }) {
    const fromEmail = tarventCommon.requireText({ value: p.fromEmail, label: 'From Email' });
    const toEmail = tarventCommon.requireText({ value: p.toEmail, label: 'To Email' });
    const subject = tarventCommon.requireText({ value: p.subject, label: 'Subject' });
    const replyToEmail = tarventCommon.requireText({ value: p.replyToEmail, label: 'Reply-To Email' });
    const groupName = tarventCommon.trimmed(p.groupName);
    const fromName = tarventCommon.trimmed(p.fromName);
    const replyToName = tarventCommon.trimmed(p.replyToName);
    const templateId = tarventCommon.trimmed(p.templateId);
    const content = typeof p.content === 'string' && p.content.trim().length > 0 ? p.content : undefined;
    tarventCommon.checkLength({ value: groupName, label: 'Transaction Group', max: 100 });
    tarventCommon.checkLength({ value: fromEmail, label: 'From Email', max: 320 });
    tarventCommon.checkLength({ value: fromName, label: 'From Name', max: 255 });
    tarventCommon.checkLength({ value: subject, label: 'Subject', max: 500 });
    tarventCommon.checkLength({ value: replyToEmail, label: 'Reply-To Email', max: 320 });
    tarventCommon.checkLength({ value: replyToName, label: 'Reply-To Name', max: 255 });
    if (!templateId && !content) {
      throw new Error('Choose a Template or enter Content.');
    }
    if (!templateId && p.mimeType !== 'HTML' && p.mimeType !== 'TEXT') {
      throw new Error('Choose a Content Type (HTML or Plain text) when sending Content without a template.');
    }
    const variables = Object.entries(p.variables ?? {}).flatMap(([name, value]) => {
      const clean = name.replace(/[^A-Za-z0-9]/g, '');
      return clean.length > 0 ? [{ name: clean, value }] : [];
    });
    const recipients = [
      { emailAddress: toEmail, type: 'TO', variables },
      ...emailList(p.ccEmail).map((emailAddress) => ({ emailAddress, type: 'CC', variables })),
      ...emailList(p.bccEmail).map((emailAddress) => ({ emailAddress, type: 'BCC', variables })),
    ];
    const results = await tarventTransport.field<TransactionResult[]>({
      auth,
      query: 'mutation CreateTransaction($input: CreateTransactionInput!) { createTransaction(input: $input) { emailAddress errorCode errorMsg requestId transactionId } }',
      variables: {
        input: {
          content: {
            templateId: templateId ?? null,
            contentBodies: templateId ? null : [{ bodyContent: (content ?? '').replace(/\[\[/g, '{{').replace(/\]\]/g, '}}'), mimeType: p.mimeType }],
          },
          groupName,
          header: {
            from: { emailAddress: fromEmail, name: fromName ?? '' },
            replyTo: { emailAddress: replyToEmail, name: replyToName ?? '' },
            subject,
          },
          recipients,
          settings: { ignoreSuppressCheck: ignoreSuppressCheck },
        },
      },
      name: 'createTransaction',
    });
    const toResult = results.find((r) => (r.emailAddress ?? '').toLowerCase() === toEmail.toLowerCase()) ?? results[0];
    if (!toResult || toResult.errorCode || toResult.errorMsg) {
      throw new TarventApiError(
        `Tarvent did not send the email to ${toEmail}: ${toResult?.errorMsg ?? 'no result returned'}${toResult?.errorCode ? ` (code ${toResult.errorCode})` : ''}`,
        toResult?.errorCode ? String(toResult.errorCode) : undefined,
        200,
        results,
      );
    }
    return {
      requestId: toResult.requestId ?? null,
      transactionId: toResult.transactionId ?? null,
      recipients: results.map((r) => ({
        emailAddress: r.emailAddress ?? null,
        transactionId: r.transactionId ?? null,
        errorCode: r.errorCode ?? null,
        errorMsg: r.errorMsg ?? null,
        sent: !r.errorCode && !r.errorMsg,
      })),
    };
}

function emailList(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.flatMap((row: unknown) => {
    const email = typeof row === 'object' && row !== null ? tarventCommon.trimmed(Reflect.get(row, 'email')) : undefined;
    return email ? [email] : [];
  });
}

type TransactionResult = {
  emailAddress?: string | null;
  errorCode?: string | number | null;
  errorMsg?: string | null;
  requestId?: string | null;
  transactionId?: string | null;
};

type TransactionInput = {
  groupName?: unknown;
  fromEmail?: unknown;
  fromName?: unknown;
  toEmail?: unknown;
  ccEmail?: unknown;
  bccEmail?: unknown;
  subject?: unknown;
  replyToEmail?: unknown;
  replyToName?: unknown;
  variables?: Record<string, unknown>;
  templateId?: unknown;
  mimeType?: unknown;
  content?: unknown;
};
