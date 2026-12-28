import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, OutputSchemaField, Property } from '@activepieces/pieces-framework';
import { fleetAuth } from '../auth';
import { FleetCredentials, fleetClient } from '../common/client';

export const getScriptResultAction = createAction({
  auth: fleetAuth,
  name: 'get_script_result',
  classification: 'READ',
  displayName: 'Get Script Result',
  description: 'Gets the status, exit code and output of a script run by its execution ID.',
  audience: 'both',
  aiMetadata: {
    description:
      'Get the result of a Fleet script run by execution ID (from Run Script on Host or a ran_script activity). Status is pending until the host reports back. Read-only and safe to retry; call again later while pending.',
    idempotent: true,
  },
  props: {
    execution_id: Property.ShortText({
      displayName: 'Execution ID',
      description: 'The execution ID returned by Run Script on Host.',
      placeholder: 'e797d6c6-3aae-11ee-be56-0242ac120002',
      required: true,
    }),
  },
  outputSchema: { fields: scriptResultFields() },
  async run(context) {
    return getScriptResult({ auth: context.auth.props, executionId: context.propsValue.execution_id });
  },
});

export const fleetScripts = { getScriptResult, mapScriptResult, scriptResultFields };

async function getScriptResult({ auth, executionId }: { auth: FleetCredentials; executionId: string }): Promise<ScriptResult> {
  const id = executionId.trim();
  if (id.length === 0) {
    throw new Error('Enter an execution ID.');
  }
  const response = await fleetClient.request<unknown>({
    auth,
    method: HttpMethod.GET,
    path: `/scripts/results/${encodeURIComponent(id)}`,
  });
  if (!fleetClient.isRecord(response.body)) {
    throw new Error('Fleet returned an unexpected script result response.');
  }
  return mapScriptResult({ raw: response.body, executionId: id });
}

function mapScriptResult({ raw, executionId }: { raw: Record<string, unknown>; executionId: string }): ScriptResult {
  const exitCode = fleetClient.readNumber(raw['exit_code']);
  const hostTimeout = fleetClient.readBoolean(raw['host_timeout']) ?? false;
  return {
    execution_id: fleetClient.readString(raw['execution_id']) ?? executionId,
    host_id: fleetClient.readNumber(raw['host_id']),
    hostname: fleetClient.readString(raw['hostname']),
    status: hostTimeout ? 'timed_out' : exitCode === null ? 'pending' : 'completed',
    exit_code: exitCode,
    output: fleetClient.readString(raw['output']),
    message: fleetClient.readString(raw['message']),
    runtime: fleetClient.readNumber(raw['runtime']),
    script_id: fleetClient.readNumber(raw['script_id']),
    created_at: fleetClient.readString(raw['created_at']),
  };
}

function scriptResultFields(): OutputSchemaField[] {
  return [
    { key: 'execution_id', label: 'Execution ID' },
    { key: 'host_id', label: 'Host ID', format: 'number' },
    { key: 'hostname', label: 'Hostname' },
    { key: 'status', label: 'Status', description: 'pending, completed or timed_out.' },
    { key: 'exit_code', label: 'Exit Code', format: 'number' },
    { key: 'output', label: 'Output' },
    { key: 'message', label: 'Message' },
    { key: 'runtime', label: 'Runtime (seconds)', format: 'number' },
    { key: 'script_id', label: 'Script ID', format: 'number' },
    { key: 'created_at', label: 'Created At', format: 'datetime' },
  ];
}

export type ScriptResult = {
  execution_id: string;
  host_id: number | null;
  hostname: string | null;
  status: 'pending' | 'completed' | 'timed_out';
  exit_code: number | null;
  output: string | null;
  message: string | null;
  runtime: number | null;
  script_id: number | null;
  created_at: string | null;
};
