import { Agent, request } from 'node:https';

export type Answer = { status: number; body: unknown };

export type Call = { method: 'GET' | 'POST'; headers: Record<string, string>; body?: unknown };

// How long a connection may say nothing.
const QUIET_MS = 60_000;

// Every request carries the API key, so the server's certificate is checked whatever the process is set to. It takes an
// agent of its own: the shared one's options win over a request's, and any code in the process can change them.
const options = {
  rejectUnauthorized: true,
  proxyEnv: usesEnvProxy(process.env, process.execArgv) ? process.env : undefined,
};
const agent = new Agent(options);

// Whether the process is told to take its proxy from the environment, in any of the ways Node's fetch follows.
export function usesEnvProxy(env: Record<string, string | undefined>, flags: string[]): boolean {
  return env['NODE_USE_ENV_PROXY'] === '1' || [...flags, ...(env['NODE_OPTIONS'] ?? '').split(/\s+/)].includes('--use-env-proxy');
}

// Rejects when no answer came: any status is an answer.
export function send(url: string, call: Call): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const fail = (error: Error) => reject(new Error(`VPNDetection could not be reached: ${error.message}`));
    const payload = call.body === undefined ? undefined : JSON.stringify(call.body);
    const headers = payload === undefined ? call.headers : { ...call.headers, 'Content-Type': 'application/json' };
    const sent = request(url, { method: call.method, headers, agent, timeout: QUIET_MS }, (response) => {
      const chunks: Buffer[] = [];
      response.on('data', (chunk: Buffer) => chunks.push(chunk));
      response.on('error', fail);
      response.on('end', () => resolve({ status: response.statusCode ?? 0, body: read(Buffer.concat(chunks).toString('utf8')) }));
    });
    sent.on('timeout', () => sent.destroy(new Error('no answer within a minute')));
    sent.on('error', fail);
    sent.end(payload);
  });
}

// What a proxy on the way answers may be no JSON.
function read(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}
