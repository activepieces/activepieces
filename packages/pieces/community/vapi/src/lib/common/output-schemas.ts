import { OutputSchema, OutputSchemaField } from '@activepieces/pieces-framework';

const callFields: OutputSchemaField[] = [
  { key: 'id', label: 'Call ID', description: 'Use this to get or delete the call later.' },
  { key: 'type', label: 'Type', description: 'e.g. outboundPhoneCall, inboundPhoneCall, webCall.' },
  { key: 'status', label: 'Status', description: 'scheduled, queued, ringing, in-progress, forwarding or ended.' },
  { key: 'endedReason', label: 'Ended Reason' },
  { key: 'name', label: 'Call Name' },
  { key: 'assistantId', label: 'Assistant ID' },
  { key: 'squadId', label: 'Squad ID' },
  { key: 'phoneNumberId', label: 'Phone Number ID' },
  {
    key: 'customer',
    label: 'Customer',
    children: [
      { key: 'number', label: 'Customer Number' },
      { key: 'name', label: 'Customer Name' },
    ],
  },
  { key: 'startedAt', label: 'Started At', format: 'datetime' },
  { key: 'endedAt', label: 'Ended At', format: 'datetime' },
  { key: 'cost', label: 'Cost (USD)', format: 'number' },
  { key: 'transcript', label: 'Transcript (top level)' },
  { key: 'summary', label: 'Summary (top level)' },
  {
    key: 'messages',
    label: 'Messages',
    listItems: [
      { key: 'role', label: 'Role' },
      { key: 'message', label: 'Message' },
      { key: 'assistantId', label: 'Assistant ID' },
      { key: 'assistantName', label: 'Assistant Name' },
      { key: 'confidence', label: 'Confidence' },
      { key: 'confidenceSource', label: 'Confidence Source' },
      { key: 'duration', label: 'Duration' },
      { key: 'endTime', label: 'End Time' },
      { key: 'metadata', label: 'Metadata' },
      { key: 'secondsFromStart', label: 'Seconds From Start' },
      { key: 'source', label: 'Source' },
      { key: 'time', label: 'Time' },
    ],
  },
  { key: 'assistantOverrides', label: 'Assistant Overrides' },
  {
    key: 'artifact',
    label: 'Artifact',
    children: [
      { key: 'transcript', label: 'Transcript' },
      { key: 'recordingUrl', label: 'Recording URL', format: 'url' },
      { key: 'stereoRecordingUrl', label: 'Stereo Recording URL', format: 'url' },
    { key: 'assistantActivations', label: 'Assistant Activations' },
    { key: 'logUrl', label: 'Log URL', format: 'url' },
    { key: 'messages', label: 'Messages' },
    { key: 'messagesOpenAIFormatted', label: 'Messages Open AIFormatted' },
    { key: 'nodes', label: 'Nodes' },
    { key: 'performanceMetrics', label: 'Performance Metrics' },
    { key: 'recording', label: 'Recording' },
    { key: 'scorecards', label: 'Scorecards' },
    { key: 'transfers', label: 'Transfers' },
    { key: 'variableValues', label: 'Variable Values' },
    { key: 'variables', label: 'Variables' },
    ],
  },
  {
    key: 'analysis',
    label: 'Analysis',
    children: [
      { key: 'summary', label: 'Summary' },
      { key: 'successEvaluation', label: 'Success Evaluation' },
    ],
  },
  { key: 'orgId', label: 'Organization ID' },
  { key: 'createdAt', label: 'Created At', format: 'datetime' },
  { key: 'updatedAt', label: 'Updated At', format: 'datetime' },
  { key: 'assistant', label: 'Assistant' },
  { key: 'assistantOverride', label: 'Assistant Override' },
  { key: 'assistantVersion', label: 'Assistant Version' },
  { key: 'assistants', label: 'Assistants' },
  { key: 'costBreakdown', label: 'Cost Breakdown' },
  { key: 'costs', label: 'Costs' },
  { key: 'destination', label: 'Destination' },
  { key: 'ended_message', label: 'Ended message' },
  { key: 'forwardedPhoneNumber', label: 'Forwarded Phone Number' },
  { key: 'maxDurationSeconds', label: 'Max Duration Seconds' },
  { key: 'metadata', label: 'Metadata' },
  { key: 'monitor', label: 'Monitor' },
  { key: 'phoneCallProvider', label: 'Phone Call Provider' },
  { key: 'phoneCallProviderBypassEnabled', label: 'Phone Call Provider Bypass Enabled' },
  { key: 'phoneCallProviderDetails', label: 'Phone Call Provider Details' },
  { key: 'phoneCallProviderId', label: 'Phone Call Provider ID' },
  { key: 'phoneCallTransport', label: 'Phone Call Transport' },
  { key: 'phoneNumber', label: 'Phone Number' },
  { key: 'recordingUrl', label: 'Recording URL', format: 'url' },
  { key: 'schedulePlan', label: 'Schedule Plan' },
  { key: 'squad', label: 'Squad' },
  { key: 'squad_overrides', label: 'Squad overrides' },
  { key: 'stereoRecordingUrl', label: 'Stereo Recording URL', format: 'url' },
  { key: 'transport', label: 'Transport' },
  { key: 'twilioCallSid', label: 'Twilio Call SID' },
  { key: 'twilioCallStatus', label: 'Twilio Call Status' },
  { key: 'webCallSipUri', label: 'Web Call SIP Uri' },
  { key: 'workflow', label: 'Workflow' },
  { key: 'workflowId', label: 'Workflow ID' },
  { key: 'workflowOverrides', label: 'Workflow Overrides' },
];

const assistantFields: OutputSchemaField[] = [
  { key: 'id', label: 'Assistant ID' },
  { key: 'name', label: 'Name' },
  { key: 'firstMessage', label: 'First Message' },
  { key: 'firstMessageMode', label: 'First Message Mode' },
  { key: 'endCallMessage', label: 'End Call Message' },
  {
    key: 'model',
    label: 'Model',
    children: [
      { key: 'provider', label: 'Model Provider' },
      { key: 'model', label: 'Model Name' },
      { key: 'temperature', label: 'Temperature', format: 'number' },
      { key: 'messages', label: 'Model Messages', listItems: [{ key: 'role', label: 'Role' }, { key: 'content', label: 'Content' }] },
    ],
  },
  {
    key: 'transcriber',
    label: 'Transcriber',
    children: [
      { key: 'provider', label: 'Transcriber Provider' },
      { key: 'model', label: 'Transcriber Model' },
      { key: 'language', label: 'Language' },
      { key: 'languages', label: 'Languages' },
    ],
  },
  {
    key: 'voice',
    label: 'Voice',
    children: [
      { key: 'provider', label: 'Voice Provider' },
      { key: 'voiceId', label: 'Voice ID' },
      { key: 'version', label: 'Voice Version' },
    ],
  },
  {
    key: 'server',
    label: 'Server',
    children: [{ key: 'url', label: 'Server URL', format: 'url' }],
  },
  { key: 'orgId', label: 'Organization ID' },
  { key: 'createdAt', label: 'Created At', format: 'datetime' },
  { key: 'updatedAt', label: 'Updated At', format: 'datetime' },
  { key: 'analysisPlan', label: 'Analysis Plan' },
  { key: 'backgroundDenoisingEnabled', label: 'Background Denoising Enabled' },
  { key: 'clientMessages', label: 'Client Messages' },
  { key: 'endCallPhrases', label: 'End Call Phrases' },
  { key: 'fallbackWarnings', label: 'Fallback Warnings' },
  { key: 'hipaaEnabled', label: 'HIPAA Enabled' },
  { key: 'latestVersion', label: 'Latest Version' },
  { key: 'metadata', label: 'Metadata' },
  { key: 'serverMessages', label: 'Server Messages' },
  { key: 'startSpeakingPlan', label: 'Start Speaking Plan' },
  { key: 'voicemailMessage', label: 'Voicemail Message' },
];

const phoneNumberFields: OutputSchemaField[] = [
  { key: 'id', label: 'Phone Number ID' },
  { key: 'number', label: 'Number' },
  { key: 'name', label: 'Name' },
  { key: 'provider', label: 'Provider', description: 'vapi, twilio, vonage, telnyx or byo-phone-number.' },
  { key: 'status', label: 'Status' },
  { key: 'assistantId', label: 'Assistant ID' },
  { key: 'squadId', label: 'Squad ID' },
  { key: 'orgId', label: 'Organization ID' },
  { key: 'createdAt', label: 'Created At', format: 'datetime' },
  { key: 'updatedAt', label: 'Updated At', format: 'datetime' },
  { key: 'providerResourceId', label: 'Provider Resource ID' },
];

const toolFields: OutputSchemaField[] = [
  { key: 'id', label: 'Tool ID' },
  { key: 'type', label: 'Type', description: 'e.g. function, transferCall, endCall, apiRequest, query.' },
  {
    key: 'function',
    label: 'Function',
    children: [
      { key: 'name', label: 'Function Name' },
      { key: 'description', label: 'Function Description' },
      { key: 'parameters', label: 'Function Parameters' },
    ],
  },
  {
    key: 'server',
    label: 'Server',
    children: [{ key: 'url', label: 'Server URL', format: 'url' }],
  },
  { key: 'orgId', label: 'Organization ID' },
  { key: 'createdAt', label: 'Created At', format: 'datetime' },
  { key: 'updatedAt', label: 'Updated At', format: 'datetime' },
  { key: 'latestVersion', label: 'Latest Version' },
];

const squadFields: OutputSchemaField[] = [
  { key: 'id', label: 'Squad ID' },
  { key: 'name', label: 'Name' },
  {
    key: 'members',
    label: 'Members',
    listItems: [{ key: 'assistantId', label: 'Assistant ID' }],
  },
  { key: 'orgId', label: 'Organization ID' },
  { key: 'createdAt', label: 'Created At', format: 'datetime' },
  { key: 'updatedAt', label: 'Updated At', format: 'datetime' },
  { key: 'latestVersion', label: 'Latest Version' },
];

const fileFields: OutputSchemaField[] = [
  { key: 'id', label: 'File ID' },
  { key: 'name', label: 'Name' },
  { key: 'originalName', label: 'Original Name' },
  { key: 'mimetype', label: 'MIME Type' },
  { key: 'object', label: 'Object Type' },
  { key: 'purpose', label: 'Purpose' },
  { key: 'bytes', label: 'Size', format: 'filesize' },
  { key: 'status', label: 'Status', description: 'processing, done or failed.' },
  { key: 'url', label: 'URL', format: 'url' },
  { key: 'orgId', label: 'Organization ID' },
  { key: 'createdAt', label: 'Created At', format: 'datetime' },
  { key: 'updatedAt', label: 'Updated At', format: 'datetime' },
  { key: 'bucket', label: 'Bucket' },
  { key: 'metadata', label: 'Metadata' },
  { key: 'path', label: 'Path' },
];

const placedCallFields: OutputSchemaField[] = [
  { key: 'id', label: 'Call ID', description: 'Pass this to Get Call Result to read the outcome.' },
  { key: 'status', label: 'Status' },
  { key: 'assistantId', label: 'Assistant ID' },
  { key: 'phoneNumberId', label: 'Phone Number ID' },
  { key: 'customerNumber', label: 'Customer Number' },
  { key: 'createdAt', label: 'Created At', format: 'datetime' },
];

const callResultFields: OutputSchemaField[] = [
  { key: 'id', label: 'Call ID' },
  { key: 'status', label: 'Status' },
  { key: 'endedReason', label: 'Ended Reason' },
  { key: 'startedAt', label: 'Started At', format: 'datetime' },
  { key: 'endedAt', label: 'Ended At', format: 'datetime' },
  { key: 'durationSeconds', label: 'Duration (seconds)', format: 'number' },
  { key: 'cost', label: 'Cost (USD)', format: 'number' },
  { key: 'summary', label: 'Summary' },
  { key: 'transcript', label: 'Transcript' },
  { key: 'recordingUrl', label: 'Recording URL', format: 'url' },
  { key: 'successEvaluation', label: 'Success Evaluation' },
];

const callSummaryFields: OutputSchemaField[] = [
  { key: 'id', label: 'Call ID' },
  { key: 'status', label: 'Status' },
  { key: 'endedReason', label: 'Ended Reason' },
  { key: 'customerNumber', label: 'Customer Number' },
  { key: 'createdAt', label: 'Created At', format: 'datetime' },
  { key: 'cost', label: 'Cost (USD)', format: 'number' },
];

const assistantSettingsFields: OutputSchemaField[] = [
  { key: 'id', label: 'Assistant ID' },
  { key: 'name', label: 'Name' },
  { key: 'firstMessage', label: 'First Message' },
  { key: 'endCallMessage', label: 'End Call Message' },
  { key: 'model', label: 'Model Name' },
  { key: 'provider', label: 'Model Provider' },
  { key: 'systemPrompt', label: 'System Prompt' },
];

export const vapiOutputSchemas = {
  call: { fields: callFields },
  listCalls: { fields: [{ key: 'calls', label: 'Calls', labelKey: 'id', listItems: callFields }] },
  placedCall: { fields: placedCallFields },
  callResult: { fields: callResultFields },
  findCalls: {
    fields: [
      { key: 'calls', label: 'Calls', labelKey: 'id', listItems: callSummaryFields },
      {
        key: 'truncated',
        label: 'Truncated',
        format: 'boolean',
        description: 'True when only the most recent 1000 calls were searched and more exist, so a match may be missing.',
      },
    ],
  },
  assistant: { fields: assistantFields },
  listAssistants: {
    fields: [{ key: 'assistants', label: 'Assistants', labelKey: 'name', listItems: assistantFields }],
  },
  assistantSettings: { fields: assistantSettingsFields },
  findAssistant: {
    fields: [
      {
        key: 'assistants',
        label: 'Assistants',
        labelKey: 'name',
        listItems: [
          { key: 'id', label: 'Assistant ID' },
          { key: 'name', label: 'Name' },
          { key: 'createdAt', label: 'Created At', format: 'datetime' },
        ],
      },
      { key: 'truncated', label: 'Truncated', format: 'boolean', description: 'True when only the most recent 1000 records were searched and more exist, so a match may be missing.' },
    ],
  },
  phoneNumber: { fields: phoneNumberFields },
  listPhoneNumbers: {
    fields: [{ key: 'phoneNumbers', label: 'Phone Numbers', labelKey: 'number', listItems: phoneNumberFields }],
  },
  findPhoneNumber: {
    fields: [
      {
        key: 'phoneNumbers',
        label: 'Phone Numbers',
        labelKey: 'number',
        listItems: [
          { key: 'id', label: 'Phone Number ID' },
          { key: 'number', label: 'Number' },
          { key: 'name', label: 'Name' },
          { key: 'provider', label: 'Provider' },
          { key: 'assistantId', label: 'Assistant ID' },
          { key: 'squadId', label: 'Squad ID' },
        ],
      },
      { key: 'truncated', label: 'Truncated', format: 'boolean', description: 'True when only the most recent 1000 records were searched and more exist, so a match may be missing.' },
    ],
  },
  tool: { fields: toolFields },
  listTools: { fields: [{ key: 'tools', label: 'Tools', labelKey: 'id', listItems: toolFields }] },
  findTool: {
    fields: [
      {
        key: 'tools',
        label: 'Tools',
        labelKey: 'name',
        listItems: [
          { key: 'id', label: 'Tool ID' },
          { key: 'type', label: 'Type' },
          { key: 'name', label: 'Name' },
          { key: 'description', label: 'Description' },
        ],
      },
      { key: 'truncated', label: 'Truncated', format: 'boolean', description: 'True when only the most recent 1000 records were searched and more exist, so a match may be missing.' },
    ],
  },
  squad: { fields: squadFields },
  listSquads: { fields: [{ key: 'squads', label: 'Squads', labelKey: 'name', listItems: squadFields }] },
  findSquad: {
    fields: [
      {
        key: 'squads',
        label: 'Squads',
        labelKey: 'name',
        listItems: [
          { key: 'id', label: 'Squad ID' },
          { key: 'name', label: 'Name' },
          { key: 'memberAssistantIds', label: 'Member Assistant IDs' },
        ],
      },
      { key: 'truncated', label: 'Truncated', format: 'boolean', description: 'True when only the most recent 1000 records were searched and more exist, so a match may be missing.' },
    ],
  },
  file: { fields: fileFields },
  listFiles: { fields: [{ key: 'files', label: 'Files', labelKey: 'name', listItems: fileFields }] },
  findFile: {
    fields: [
      {
        key: 'files',
        label: 'Files',
        labelKey: 'name',
        listItems: [
          { key: 'id', label: 'File ID' },
          { key: 'name', label: 'Name' },
          { key: 'status', label: 'Status' },
          { key: 'bytes', label: 'Size', format: 'filesize' },
          { key: 'createdAt', label: 'Created At', format: 'datetime' },
        ],
      },
      { key: 'truncated', label: 'Truncated', format: 'boolean', description: 'True when only the most recent 1000 records were searched and more exist, so a match may be missing.' },
    ],
  },
} satisfies Record<string, OutputSchema>;
