import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { fleetAuth } from '../auth';
import { FleetApiError, FleetCredentials, fleetClient } from '../common/client';
import { fleetProps } from '../common/props';
import { fleetScripts, ScriptResult } from './get-script-result';

export const runScriptAction = createAction({
  auth: fleetAuth,
  name: 'run_script',
  classification: 'WRITE',
  displayName: 'Run Script on Host',
  description: 'Runs a saved script or your own script on a host. Each run, including a retry, runs it again.',
  audience: 'both',
  aiMetadata: {
    description:
      'Queue a script on one Fleet host; pass the host as a serial number, UUID or hostname, or as id:<n> with the numeric id from List or Search Hosts or List Hosts by Policy Result (for example id:42). Set script_source to "saved" with a saved script ID, or to "contents" with inline script contents (under 10,000 characters); only the field that matches script_source is used. Mode "async" returns the execution ID at once (check it with Get Script Result); "wait" polls for up to the timeout (at most 120 seconds). Each call starts a new run, so retries run the script again. Activepieces replaces any {{...}} in inline contents before sending, so scripts that need literal double braces must be saved in Fleet and run by ID.',
    idempotent: false,
  },
  props: {
    host: fleetProps.host(),
    script_source: Property.StaticDropdown<string>({
      displayName: 'Script Source',
      description: 'Which script to run. Saved script uses Saved Script; Script contents uses Script Contents. The other field is ignored.',
      required: true,
      display: 'cards',
      options: {
        options: [
          { label: 'Saved script', value: 'saved', description: 'A script saved in Fleet', icon: 'file' },
          { label: 'Script contents', value: 'contents', description: 'Your own script text', icon: 'code' },
        ],
      },
    }),
    script_id: Property.Dropdown({
      auth: fleetAuth,
      displayName: 'Saved Script',
      description: 'Only used when Script Source is Saved script.',
      required: false,
      refreshers: [],
      options: async ({ auth }) => {
        if (auth === undefined) {
          return { disabled: true, options: [], placeholder: 'Connect your Fleet account first' };
        }
        try {
          const result = await listScriptOptions(auth.props);
          return {
            disabled: false,
            options: result.options,
            ...(result.truncated ? { placeholder: `Showing the first ${result.options.length} scripts. Use Script Contents for others.` } : {}),
          };
        } catch (error) {
          return { disabled: true, options: [], placeholder: `Could not load scripts: ${error instanceof Error ? error.message : String(error)}` };
        }
      },
    }),
    script_contents: Property.LongText({
      displayName: 'Script Contents',
      description: 'Only used when Script Source is Script contents. Under 10,000 characters; text in {{ }} is replaced before it runs.',
      placeholder: 'echo "hello"',
      required: false,
    }),
    mode: Property.StaticDropdown<string>({
      displayName: 'Mode',
      description: "Return now, or wait for the script's result.",
      required: true,
      defaultValue: 'async',
      display: 'cards',
      options: {
        options: [
          { label: 'Queue only', value: 'async', description: 'Return the execution ID now', icon: 'send' },
          { label: 'Wait for result', value: 'wait', description: 'Wait up to the timeout', icon: 'inbox' },
        ],
      },
    }),
    timeout_seconds: Property.Number({
      displayName: 'Wait Timeout (seconds)',
      description: 'Wait for result only: seconds to wait (1-120).',
      placeholder: '60',
      required: false,
      defaultValue: 60,
    }),
  },
  outputSchema: { fields: fleetScripts.scriptResultFields() },
  async run(context) {
    const input = validateInput({
      scriptSource: context.propsValue.script_source,
      scriptId: context.propsValue.script_id,
      scriptContents: context.propsValue.script_contents,
      mode: context.propsValue.mode,
      timeoutSeconds: context.propsValue.timeout_seconds,
    });
    const auth = context.auth.props;
    const hostId = await fleetClient.resolveHostId({ auth, host: context.propsValue.host });
    return runScript({ auth, hostId, ...input });
  },
});

export const fleetRunScript = { validateInput, runScript, listScriptOptions };

function validateInput({ scriptSource, scriptId, scriptContents, mode, timeoutSeconds }: { scriptSource?: unknown; scriptId: unknown; scriptContents: unknown; mode: unknown; timeoutSeconds: unknown }): ValidatedInput {
  const { id, contents } = pickScript({ scriptSource, scriptId, scriptContents });
  if (contents !== undefined && contents.length >= MAX_SCRIPT_LENGTH) {
    throw new Error(`Script Contents must be under ${MAX_SCRIPT_LENGTH} characters (got ${contents.length}). Save longer scripts in Fleet and pick them as Saved Script.`);
  }
  if (mode !== 'async' && mode !== 'wait') {
    throw new Error('Mode must be "async" or "wait".');
  }
  const timeout = timeoutSeconds === undefined || timeoutSeconds === null || timeoutSeconds === '' || mode === 'async' ? DEFAULT_TIMEOUT_SECONDS : Number(timeoutSeconds);
  if (!Number.isFinite(timeout) || timeout < 1 || timeout > MAX_TIMEOUT_SECONDS) {
    throw new Error(`Wait Timeout must be between 1 and ${MAX_TIMEOUT_SECONDS} seconds.`);
  }
  return { scriptId: id, scriptContents: contents, mode, timeoutSeconds: Math.trunc(timeout) };
}

function pickScript({ scriptSource, scriptId, scriptContents }: { scriptSource: unknown; scriptId: unknown; scriptContents: unknown }): { id: number | undefined; contents: string | undefined } {
  const hasId = scriptId !== undefined && scriptId !== null && scriptId !== '';
  const contents = typeof scriptContents === 'string' && scriptContents.trim().length > 0 ? scriptContents : undefined;
  if (scriptSource === 'saved') {
    if (!hasId) {
      throw new Error('Script Source is Saved script, so pick a script under Saved Script.');
    }
    return { id: fleetProps.readOptionalInteger({ value: scriptId, name: 'Saved Script' }), contents: undefined };
  }
  if (scriptSource === 'contents') {
    if (contents === undefined) {
      throw new Error('Script Source is Script contents, so fill in Script Contents.');
    }
    return { id: undefined, contents };
  }
  if (scriptSource !== undefined && scriptSource !== null && scriptSource !== '') {
    throw new Error('Script Source must be "saved" or "contents".');
  }
  if (hasId === (contents !== undefined)) {
    throw new Error('Set Script Source, or fill in exactly one of Saved Script or Script Contents.');
  }
  return hasId ? { id: fleetProps.readOptionalInteger({ value: scriptId, name: 'Saved Script' }), contents: undefined } : { id: undefined, contents };
}

async function runScript({ auth, hostId, scriptId, scriptContents, mode, timeoutSeconds, now = Date.now, wait = fleetClient.sleep }: RunScriptParams): Promise<ScriptResult> {
  const response = await fleetClient.request<unknown>({
    auth,
    method: HttpMethod.POST,
    path: '/scripts/run',
    body: { host_id: hostId, ...(scriptId === undefined ? { script_contents: scriptContents } : { script_id: scriptId }) },
    redactBody: true,
  });
  const executionId = fleetClient.isRecord(response.body) ? fleetClient.readString(response.body['execution_id']) : null;
  if (executionId === null) {
    throw new Error('Fleet accepted the script but returned no execution ID.');
  }
  const queued: ScriptResult = {
    execution_id: executionId,
    host_id: hostId,
    hostname: null,
    status: 'pending',
    exit_code: null,
    output: null,
    message: null,
    runtime: null,
    script_id: scriptId ?? null,
    created_at: null,
  };
  if (mode === 'async') {
    return queued;
  }
  const deadline = now() + timeoutSeconds * 1000;
  let latest = queued;
  while (now() < deadline) {
    await wait(Math.min(POLL_INTERVAL_MS, Math.max(0, deadline - now())));
    latest = await pollResult({ auth, executionId });
    if (latest.status !== 'pending') {
      return latest;
    }
  }
  return latest;
}

async function pollResult({ auth, executionId }: { auth: FleetCredentials; executionId: string }): Promise<ScriptResult> {
  try {
    return await fleetScripts.getScriptResult({ auth, executionId });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    const message = `The script was queued as ${executionId}, but checking its result failed: ${reason} Check it with Get Script Result.`;
    if (error instanceof FleetApiError) {
      throw new FleetApiError({ message, status: error.status, responseBody: error.responseBody });
    }
    throw new Error(message, { cause: error });
  }
}

async function listScriptOptions(auth: FleetCredentials): Promise<{ options: { label: string; value: number }[]; truncated: boolean }> {
  let options: { label: string; value: number }[] = [];
  for (let page = 0; page < MAX_SCRIPT_PAGES; page++) {
    const response = await fleetClient.request<unknown>({ auth, method: HttpMethod.GET, path: '/scripts', queryParams: { page, per_page: SCRIPT_PAGE_SIZE } });
    const body = response.body;
    const scripts = fleetClient.isRecord(body) && Array.isArray(body['scripts']) ? body['scripts'].filter(fleetClient.isRecord) : [];
    const pageOptions = scripts.flatMap((script) => {
      const id = fleetClient.readNumber(script['id']);
      const name = fleetClient.readString(script['name']);
      return id === null ? [] : [{ label: name ?? `Script ${id}`, value: id }];
    });
    options = [...options, ...pageOptions];
    const meta = fleetClient.isRecord(body) ? body['meta'] : undefined;
    const hasNext = fleetClient.isRecord(meta) ? fleetClient.readBoolean(meta['has_next_results']) ?? false : false;
    if (!hasNext || scripts.length === 0) {
      return { options, truncated: false };
    }
  }
  return { options, truncated: true };
}

const MAX_SCRIPT_LENGTH = 10000;
const DEFAULT_TIMEOUT_SECONDS = 60;
const MAX_TIMEOUT_SECONDS = 120;
const POLL_INTERVAL_MS = 5000;
const SCRIPT_PAGE_SIZE = 100;
const MAX_SCRIPT_PAGES = 5;

type ValidatedInput = {
  scriptId: number | undefined;
  scriptContents: string | undefined;
  mode: 'async' | 'wait';
  timeoutSeconds: number;
};

type RunScriptParams = ValidatedInput & {
  auth: FleetCredentials;
  hostId: number;
  now?: () => number;
  wait?: (ms: number) => Promise<void>;
};
