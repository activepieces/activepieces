import { OutputSchema } from '@activepieces/pieces-framework';

const addressObjectFields: OutputSchema['fields'] = [
  { key: 'text', label: 'Text' },
  {
    key: 'value',
    label: 'Addresses',
    labelKey: 'name',
    listItems: [
      { key: 'address', label: 'Email', format: 'email' },
      { key: 'name', label: 'Name' },
    ],
  },
];

const attachmentFields: OutputSchema['fields'] = [
  { key: 'fileName', label: 'File Name' },
  { key: 'mimeType', label: 'MIME Type' },
  { key: 'size', label: 'Size', format: 'filesize' },
  { key: 'data', label: 'Download URL', format: 'url' },
  { key: 'error', label: 'Error' },
];

const parsedMessageFields: OutputSchema['fields'] = [
  { key: 'id', label: 'Message ID' },
  { key: 'subject', label: 'Subject' },
  { key: 'from', label: 'From', children: addressObjectFields },
  { key: 'to', label: 'To', children: addressObjectFields },
  { key: 'cc', label: 'Cc', children: addressObjectFields },
  { key: 'date', label: 'Date', format: 'datetime' },
  { key: 'messageId', label: 'RFC Message-ID' },
  { key: 'headers', label: 'Headers', dynamicKey: true },
  { key: 'text', label: 'Text Body' },
  { key: 'html', label: 'HTML Body', format: 'html' },
  {
    key: 'attachments',
    label: 'Attachments',
    labelKey: 'fileName',
    listItems: attachmentFields,
  },
];

const messageSendResultFields: OutputSchema['fields'] = [
  { key: 'id', label: 'Message ID' },
  { key: 'threadId', label: 'Thread ID' },
  { key: 'labelIds', label: 'Labels' },
];

const gmailMessageResourceFields: OutputSchema['fields'] = [
  { key: 'id', label: 'Message ID' },
  { key: 'threadId', label: 'Thread ID' },
  { key: 'labelIds', label: 'Labels' },
  { key: 'snippet', label: 'Snippet' },
  { key: 'internalDate', label: 'Internal Date', format: 'datetime' },
  { key: 'sizeEstimate', label: 'Size Estimate', format: 'filesize' },
];

const draftMutationFields: OutputSchema['fields'] = [
  { key: 'id', label: 'Draft ID' },
  {
    key: 'message',
    label: 'Message',
    children: [
      { key: 'id', label: 'Message ID' },
      { key: 'threadId', label: 'Thread ID' },
      { key: 'labelIds', label: 'Labels' },
    ],
  },
];

const gmailLabelBaseFields: OutputSchema['fields'] = [
  { key: 'id', label: 'Label ID' },
  { key: 'name', label: 'Name' },
  { key: 'type', label: 'Type' },
  { key: 'messageListVisibility', label: 'Message List Visibility' },
  { key: 'labelListVisibility', label: 'Label List Visibility' },
  {
    key: 'color',
    label: 'Color',
    children: [
      { key: 'textColor', label: 'Text Color' },
      { key: 'backgroundColor', label: 'Background Color' },
    ],
  },
];

const historyRecordMessageFields: OutputSchema['fields'] = [
  { key: 'id', label: 'Message ID' },
  { key: 'threadId', label: 'Thread ID' },
  { key: 'labelIds', label: 'Labels' },
];

export const sendEmailActionOutputSchema: OutputSchema = {
  fields: [
    {
      key: 'messageId',
      label: 'Message ID',
      value: 'data.id',
    },
    {
      key: 'threadId',
      label: 'Thread ID',
      value: 'data.threadId',
    },
    {
      key: 'labelIds',
      label: 'Labels',
      value: 'data.labelIds',
    },
    {
      key: 'status',
      label: 'Status Code',
      value: 'status',
    },
    {
      key: 'statusText',
      label: 'Status Text',
      value: 'statusText',
    },
  ],
};

export const createDraftReplyActionOutputSchema: OutputSchema = {
  fields: [
    {
      key: 'id',
      label: 'Draft ID',
      value: 'id',
    },
    {
      key: 'subject',
      label: 'Subject',
      value: 'draftDetails.subject',
    },
    {
      key: 'replyType',
      label: 'Reply Type',
      value: 'draftDetails.replyType',
    },
    {
      key: 'includeOriginal',
      label: 'Include Original',
      value: 'draftDetails.includeOriginal',
      format: 'boolean',
    },
    {
      key: 'recipientsTo',
      label: 'To',
      value: 'draftDetails.recipients.to',
    },
    {
      key: 'recipientsCc',
      label: 'Cc',
      value: 'draftDetails.recipients.cc',
    },
    {
      key: 'message',
      label: 'Draft Message',
      children: [
        {
          key: 'id',
          label: 'Message ID',
          value: 'id',
        },
        {
          key: 'threadId',
          label: 'Thread ID',
          value: 'threadId',
        },
        {
          key: 'labelIds',
          label: 'Label IDs',
          value: 'labelIds',
        },
      ],
    },
    {
      key: 'originalMessage',
      label: 'Original Message',
      children: [
        {
          key: 'subject',
          label: 'Subject',
          value: 'subject',
        },
        {
          key: 'from',
          label: 'From',
          value: 'from',
          format: 'email',
        },
        {
          key: 'to',
          label: 'To',
          value: 'to',
          format: 'email',
        },
        {
          key: 'date',
          label: 'Date',
          value: 'date',
          format: 'datetime',
        },
        {
          key: 'id',
          label: 'Message ID',
          value: 'id',
        },
        {
          key: 'threadId',
          label: 'Thread ID',
          value: 'threadId',
        },
      ],
    },
  ],
};

export const replyToEmailActionOutputSchema: OutputSchema = {
  fields: [
    {
      key: 'id',
      label: 'Message ID',
    },
    {
      key: 'threadId',
      label: 'Thread ID',
    },
    {
      key: 'labelIds',
      label: 'Labels',
      listItems: [
        {
          key: 'label',
          label: 'Label',
          value: '',
        },
      ],
    },
  ],
};

export const gmailSearchMailActionOutputSchema: OutputSchema = {
  fields: [
    {
      key: 'found',
      label: 'Found',
      value: 'found',
      format: 'boolean',
    },
    {
      key: 'count',
      label: 'Count',
      value: 'results.count',
      format: 'number',
    },
    {
      key: 'messages',
      label: 'Messages',
      value: 'results.messages',
      labelKey: 'subject',
      listItems: [
        {
          key: 'subject',
          label: 'Subject',
          value: 'subject',
        },
        {
          key: 'fromName',
          label: 'From Name',
          value: 'from.value[0].name',
        },
        {
          key: 'fromAddress',
          label: 'From Address',
          value: 'from.value[0].address',
          format: 'email',
        },
        {
          key: 'toAddress',
          label: 'To Address',
          value: 'to.value[0].address',
          format: 'email',
        },
        {
          key: 'date',
          label: 'Date',
          value: 'date',
          format: 'datetime',
        },
        {
          key: 'text',
          label: 'Text Body',
          value: 'text',
        },
        {
          key: 'id',
          label: 'Message ID',
          value: 'id',
        },
        {
          key: 'messageId',
          label: 'RFC Message-ID',
          value: 'messageId',
        },
        {
          key: 'headers',
          label: 'Headers',
          value: 'headers',
          dynamicKey: true,
        },
        {
          key: 'replyToAddress',
          label: 'Reply-To Address',
          value: 'replyTo.value[0].address',
          format: 'email',
        },
        {
          key: 'attachments',
          label: 'Attachments',
          value: 'attachments',
          labelKey: 'fileName',
          listItems: [
            {
              key: 'fileName',
              label: 'File Name',
              value: 'fileName',
            },
            {
              key: 'mimeType',
              label: 'MIME Type',
              value: 'mimeType',
            },
            {
              key: 'size',
              label: 'Size',
              value: 'size',
              format: 'filesize',
            },
            {
              key: 'data',
              label: 'Download URL',
              value: 'data',
              format: 'url',
            },
            {
              key: 'error',
              label: 'Error',
              value: 'error',
            },
          ],
        },
      ],
    },
  ],
};

export const requestApprovalInMailActionOutputSchema: OutputSchema = {
  fields: [
    {
      key: 'approved',
      label: 'Approved',
      value: 'approved',
      format: 'boolean',
    },
  ],
};

export const gmailGetMailActionOutputSchema: OutputSchema = {
  fields: [
    {
      key: 'subject',
      label: 'Subject',
    },
    {
      key: 'from',
      label: 'From',
      value: 'from.text',
    },
    {
      key: 'to',
      label: 'To',
      value: 'to.text',
    },
    {
      key: 'date',
      label: 'Date',
      format: 'datetime',
    },
    {
      key: 'text',
      label: 'Text Body',
    },
    {
      key: 'html',
      label: 'HTML Body',
      format: 'html',
    },
    {
      key: 'id',
      label: 'Email ID',
    },
    {
      key: 'messageId',
      label: 'Message ID',
    },
    {
      key: 'headers',
      label: 'Headers',
      value: 'headers',
      dynamicKey: true,
    },
    {
      key: 'fromValue',
      label: 'From Addresses',
      value: 'from.value',
      labelKey: 'name',
      listItems: [
        {
          key: 'address',
          label: 'Address',
          format: 'email',
        },
        {
          key: 'name',
          label: 'Name',
        },
      ],
    },
    {
      key: 'toValue',
      label: 'To Addresses',
      value: 'to.value',
      labelKey: 'name',
      listItems: [
        {
          key: 'address',
          label: 'Address',
          format: 'email',
        },
        {
          key: 'name',
          label: 'Name',
        },
      ],
    },
    {
      key: 'attachments',
      label: 'Attachments',
      labelKey: 'fileName',
      listItems: attachmentFields,
    },
  ],
};

export const newAttachmentTriggerOutputSchema: OutputSchema = {
  fields: [
    {
      key: 'attachment',
      label: 'Attachment',
      children: [
        {
          key: 'fileName',
          label: 'File Name',
          value: 'fileName',
        },
        {
          key: 'mimeType',
          label: 'MIME Type',
          value: 'mimeType',
        },
        {
          key: 'size',
          label: 'Size',
          value: 'size',
          format: 'filesize',
        },
        {
          key: 'data',
          label: 'File',
          value: 'data',
          format: 'url',
        },
        {
          key: 'error',
          label: 'Error',
          value: 'error',
        },
      ],
    },
    {
      key: 'subject',
      label: 'Subject',
      value: 'message.subject',
    },
    {
      key: 'date',
      label: 'Date',
      value: 'message.date',
      format: 'datetime',
    },
    {
      key: 'from',
      label: 'From',
      value: 'message.from.text',
    },
    {
      key: 'to',
      label: 'To',
      value: 'message.to.text',
    },
    {
      key: 'id',
      label: 'Message ID',
      value: 'message.id',
    },
    {
      key: 'messageId',
      label: 'RFC Message-ID',
      value: 'message.messageId',
    },
    {
      key: 'headers',
      label: 'Headers',
      value: 'message.headers',
      dynamicKey: true,
    },
    {
      key: 'fromDetails',
      label: 'From Details',
      value: 'message.from.value',
      labelKey: 'name',
      listItems: [
        {
          key: 'address',
          label: 'Address',
          value: 'address',
          format: 'email',
        },
        {
          key: 'name',
          label: 'Name',
          value: 'name',
        },
      ],
    },
    {
      key: 'toDetails',
      label: 'To Details',
      value: 'message.to.value',
      labelKey: 'name',
      listItems: [
        {
          key: 'address',
          label: 'Address',
          value: 'address',
          format: 'email',
        },
        {
          key: 'name',
          label: 'Name',
          value: 'name',
        },
      ],
    },
    {
      key: 'html',
      label: 'HTML Body',
      value: 'message.html',
      format: 'html',
    },
  ],
};

export const newLabelTriggerOutputSchema: OutputSchema = {
  fields: [
    {
      key: 'name',
      label: 'Label Name',
    },
    {
      key: 'id',
      label: 'Label ID',
    },
    {
      key: 'type',
      label: 'Type',
    },
    {
      key: 'messageListVisibility',
      label: 'Message List Visibility',
    },
    {
      key: 'labelListVisibility',
      label: 'Label List Visibility',
    },
  ],
};

export const gmailNewEmailReceivedTriggerOutputSchema: OutputSchema = {
  fields: [
    {
      key: 'subject',
      label: 'Subject',
      value: 'message.subject',
    },
    {
      key: 'date',
      label: 'Date',
      value: 'message.date',
      format: 'datetime',
    },
    {
      key: 'fromAddress',
      label: 'From',
      value: 'message.from.text',
    },
    {
      key: 'toAddress',
      label: 'To',
      value: 'message.to.text',
    },
    {
      key: 'text',
      label: 'Body (Text)',
      value: 'message.text',
    },
    {
      key: 'html',
      label: 'Body (HTML)',
      value: 'message.html',
      format: 'html',
    },
    {
      key: 'id',
      label: 'Message ID',
      value: 'message.id',
    },
    {
      key: 'messageId',
      label: 'RFC Message-ID',
      value: 'message.messageId',
    },
    {
      key: 'headers',
      label: 'Headers',
      value: 'message.headers',
      dynamicKey: true,
    },
    {
      key: 'from',
      label: 'From Addresses',
      value: 'message.from.value',
      labelKey: 'name',
      listItems: [
        {
          key: 'address',
          label: 'Email',
          value: 'address',
          format: 'email',
        },
        {
          key: 'name',
          label: 'Name',
          value: 'name',
        },
      ],
    },
    {
      key: 'to',
      label: 'To Addresses',
      value: 'message.to.value',
      labelKey: 'name',
      listItems: [
        {
          key: 'address',
          label: 'Email',
          value: 'address',
          format: 'email',
        },
        {
          key: 'name',
          label: 'Name',
          value: 'name',
        },
      ],
    },
    {
      key: 'attachments',
      label: 'Attachments',
      value: 'message.attachments',
    },
    {
      key: 'threadId',
      label: 'Thread ID',
      value: 'thread.data.id',
    },
    {
      key: 'messages',
      label: 'Thread Messages',
      value: 'thread.data.messages',
      labelKey: 'snippet',
      listItems: [
        {
          key: 'id',
          label: 'Message ID',
          value: 'id',
        },
        {
          key: 'threadId',
          label: 'Thread ID',
          value: 'threadId',
        },
        {
          key: 'snippet',
          label: 'Snippet',
          value: 'snippet',
        },
        {
          key: 'labelIds',
          label: 'Labels',
          value: 'labelIds',
        },
        {
          key: 'sizeEstimate',
          label: 'Size Estimate',
          value: 'sizeEstimate',
          format: 'filesize',
        },
      ],
    },
  ],
};

export const newLabeledEmailTriggerOutputSchema: OutputSchema = {
  fields: [
    {
      key: 'subject',
      label: 'Subject',
      value: 'data.message.subject',
    },
    {
      key: 'from',
      label: 'From',
      value: 'data.message.from.text',
      format: 'email',
    },
    {
      key: 'to',
      label: 'To',
      value: 'data.message.to.text',
      format: 'email',
    },
    {
      key: 'text',
      label: 'Body (Text)',
      value: 'data.message.text',
    },
    {
      key: 'date',
      label: 'Date',
      value: 'data.message.date',
      format: 'datetime',
    },
    {
      key: 'id',
      label: 'Message ID',
      value: 'id',
    },
    {
      key: 'messageId',
      label: 'Internet Message ID',
      value: 'data.message.messageId',
    },
    {
      key: 'headers',
      label: 'Headers',
      value: 'data.message.headers',
      dynamicKey: true,
    },
    {
      key: 'addedAt',
      label: 'Label Added At',
      value: 'data.labelInfo.addedAt',
      format: 'datetime',
    },
    {
      key: 'attachments',
      label: 'Attachments',
      value: 'data.message.attachments',
      labelKey: 'fileName',
      listItems: attachmentFields,
    },
    {
      key: 'thread',
      label: 'Thread',
      value: 'data.thread',
      children: [
        {
          key: 'id',
          label: 'Thread ID',
          value: 'id',
        },
        {
          key: 'messages',
          label: 'Messages',
          value: 'messages',
          labelKey: 'snippet',
          listItems: [
            {
              key: 'snippet',
              label: 'Snippet',
              value: 'snippet',
            },
            {
              key: 'id',
              label: 'Message ID',
              value: 'id',
            },
            {
              key: 'threadId',
              label: 'Thread ID',
              value: 'threadId',
            },
            {
              key: 'labelIds',
              label: 'Label IDs',
              value: 'labelIds',
            },
            {
              key: 'internalDate',
              label: 'Internal Date',
              value: 'internalDate',
            },
            {
              key: 'sizeEstimate',
              label: 'Size Estimate',
              value: 'sizeEstimate',
              format: 'filesize',
            },
          ],
        },
      ],
    },
  ],
};

export const gmailAiSendEmailActionOutputSchema: OutputSchema = {
  fields: [
    { key: 'data', label: 'Message', children: messageSendResultFields },
    { key: 'status', label: 'Status Code', format: 'number' },
    { key: 'statusText', label: 'Status Text' },
  ],
};

export const gmailAiGetMessageActionOutputSchema: OutputSchema = {
  fields: parsedMessageFields,
};

export const gmailAiSearchEmailActionOutputSchema: OutputSchema = {
  fields: [
    { key: 'found', label: 'Found', format: 'boolean' },
    {
      key: 'results',
      label: 'Results',
      children: [
        { key: 'count', label: 'Count', format: 'number' },
        {
          key: 'messages',
          label: 'Messages',
          labelKey: 'subject',
          listItems: parsedMessageFields,
        },
      ],
    },
  ],
};

export const gmailAiReplyToThreadActionOutputSchema: OutputSchema = {
  fields: messageSendResultFields,
};

export const gmailForwardMessageActionOutputSchema: OutputSchema = {
  fields: messageSendResultFields,
};

export const gmailSendDraftActionOutputSchema: OutputSchema = {
  fields: messageSendResultFields,
};

export const gmailCreateDraftActionOutputSchema: OutputSchema = {
  fields: draftMutationFields,
};

export const gmailUpdateDraftActionOutputSchema: OutputSchema = {
  fields: draftMutationFields,
};

export const gmailGetDraftActionOutputSchema: OutputSchema = {
  fields: [
    { key: 'id', label: 'Draft ID' },
    { key: 'message', label: 'Message', children: gmailMessageResourceFields },
  ],
};

export const gmailListDraftsActionOutputSchema: OutputSchema = {
  fields: [
    {
      key: 'drafts',
      label: 'Drafts',
      labelKey: 'id',
      listItems: [
        { key: 'id', label: 'Draft ID' },
        {
          key: 'message',
          label: 'Message',
          children: [
            { key: 'id', label: 'Message ID' },
            { key: 'threadId', label: 'Thread ID' },
          ],
        },
      ],
    },
    { key: 'count', label: 'Count', format: 'number' },
    {
      key: 'resultSizeEstimate',
      label: 'Result Size Estimate',
      format: 'number',
    },
    { key: 'nextPageToken', label: 'Next Page Token' },
  ],
};

export const gmailGetThreadActionOutputSchema: OutputSchema = {
  fields: [
    { key: 'id', label: 'Thread ID' },
    { key: 'snippet', label: 'Snippet' },
    { key: 'historyId', label: 'History ID' },
    {
      key: 'messages',
      label: 'Messages',
      labelKey: 'snippet',
      listItems: gmailMessageResourceFields,
    },
  ],
};

export const gmailListThreadsActionOutputSchema: OutputSchema = {
  fields: [
    {
      key: 'threads',
      label: 'Threads',
      labelKey: 'snippet',
      listItems: [
        { key: 'id', label: 'Thread ID' },
        { key: 'snippet', label: 'Snippet' },
        { key: 'historyId', label: 'History ID' },
      ],
    },
    { key: 'count', label: 'Count', format: 'number' },
    {
      key: 'resultSizeEstimate',
      label: 'Result Size Estimate',
      format: 'number',
    },
    { key: 'nextPageToken', label: 'Next Page Token' },
  ],
};

export const gmailListLabelsActionOutputSchema: OutputSchema = {
  fields: [
    {
      key: 'labels',
      label: 'Labels',
      labelKey: 'name',
      listItems: gmailLabelBaseFields,
    },
    { key: 'count', label: 'Count', format: 'number' },
  ],
};

export const gmailGetLabelActionOutputSchema: OutputSchema = {
  fields: [
    ...gmailLabelBaseFields,
    { key: 'messagesTotal', label: 'Messages Total', format: 'number' },
    { key: 'messagesUnread', label: 'Messages Unread', format: 'number' },
    { key: 'threadsTotal', label: 'Threads Total', format: 'number' },
    { key: 'threadsUnread', label: 'Threads Unread', format: 'number' },
  ],
};

export const gmailCreateLabelActionOutputSchema: OutputSchema = {
  fields: gmailLabelBaseFields,
};

export const gmailAddLabelToEmailActionOutputSchema: OutputSchema = {
  fields: gmailMessageResourceFields,
};

export const gmailRemoveLabelFromEmailActionOutputSchema: OutputSchema = {
  fields: gmailMessageResourceFields,
};

export const gmailArchiveEmailActionOutputSchema: OutputSchema = {
  fields: gmailMessageResourceFields,
};

export const gmailGetOrCreateLabelActionOutputSchema: OutputSchema = {
  fields: [
    ...gmailLabelBaseFields,
    { key: 'created', label: 'Created', format: 'boolean' },
  ],
};

export const gmailModifyLabelsActionOutputSchema: OutputSchema = {
  fields: [
    { key: 'success', label: 'Success', format: 'boolean' },
    { key: 'messageCount', label: 'Message Count', format: 'number' },
    { key: 'messageIds', label: 'Message IDs' },
    { key: 'addedLabelIds', label: 'Added Label IDs' },
    { key: 'removedLabelIds', label: 'Removed Label IDs' },
  ],
};

export const gmailTrashMessageActionOutputSchema: OutputSchema = {
  fields: gmailMessageResourceFields,
};

export const gmailUntrashMessageActionOutputSchema: OutputSchema = {
  fields: gmailMessageResourceFields,
};

export const gmailUpdateLabelActionOutputSchema: OutputSchema = {
  fields: gmailLabelBaseFields,
};

export const gmailModifyThreadLabelsActionOutputSchema: OutputSchema = {
  fields: [
    { key: 'id', label: 'Thread ID' },
    { key: 'snippet', label: 'Snippet' },
    { key: 'historyId', label: 'History ID' },
    {
      key: 'messages',
      label: 'Messages',
      labelKey: 'snippet',
      listItems: gmailMessageResourceFields,
    },
  ],
};

export const gmailGetProfileActionOutputSchema: OutputSchema = {
  fields: [
    { key: 'emailAddress', label: 'Email Address', format: 'email' },
    { key: 'messagesTotal', label: 'Messages Total', format: 'number' },
    { key: 'threadsTotal', label: 'Threads Total', format: 'number' },
    { key: 'historyId', label: 'History ID' },
  ],
};

export const gmailGetAttachmentActionOutputSchema: OutputSchema = {
  fields: [
    { key: 'fileName', label: 'File Name' },
    { key: 'size', label: 'Size', format: 'filesize' },
    { key: 'data', label: 'File', format: 'url' },
  ],
};

export const gmailListHistoryActionOutputSchema: OutputSchema = {
  fields: [
    { key: 'historyId', label: 'History ID' },
    { key: 'nextPageToken', label: 'Next Page Token' },
    {
      key: 'history',
      label: 'History Records',
      labelKey: 'id',
      listItems: [
        { key: 'id', label: 'History ID' },
        {
          key: 'messages',
          label: 'Messages',
          labelKey: 'id',
          listItems: [
            { key: 'id', label: 'Message ID' },
            { key: 'threadId', label: 'Thread ID' },
          ],
        },
        {
          key: 'messagesAdded',
          label: 'Messages Added',
          listItems: [
            {
              key: 'message',
              label: 'Message',
              children: historyRecordMessageFields,
            },
          ],
        },
        {
          key: 'messagesDeleted',
          label: 'Messages Deleted',
          listItems: [
            {
              key: 'message',
              label: 'Message',
              children: historyRecordMessageFields,
            },
          ],
        },
        {
          key: 'labelsAdded',
          label: 'Labels Added',
          listItems: [
            {
              key: 'message',
              label: 'Message',
              children: historyRecordMessageFields,
            },
            { key: 'labelIds', label: 'Added Label IDs' },
          ],
        },
        {
          key: 'labelsRemoved',
          label: 'Labels Removed',
          listItems: [
            {
              key: 'message',
              label: 'Message',
              children: historyRecordMessageFields,
            },
            { key: 'labelIds', label: 'Removed Label IDs' },
          ],
        },
      ],
    },
  ],
};
