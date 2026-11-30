/**
 * @vitest-environment jsdom
 */
import { ProjectWithLimits } from '@activepieces/shared';
import { AxiosError, AxiosHeaders } from 'axios';
import { describe, expect, it, vi } from 'vitest';

vi.mock('i18next', () => ({
  t: (key: string, values?: Record<string, string | number>) =>
    Object.entries(values ?? {}).reduce(
      (text, [name, value]) => text.replace(`{${name}}`, String(value)),
      key,
    ),
}));

const { projectDeleteUtils } = await import(
  '@/app/routes/platform/projects/project-delete-utils'
);

function httpError(status: number, message?: string): AxiosError {
  const config = { headers: new AxiosHeaders() };
  return new AxiosError('Request failed', undefined, config, undefined, {
    status,
    statusText: '',
    headers: {},
    config,
    data: message ? { code: 'VALIDATION', params: { message } } : {},
  });
}

function failure(displayName: string, error: unknown = httpError(500)) {
  return { project: { displayName } as ProjectWithLimits, error };
}

const defaultProjectError = httpError(
  400,
  'Remove this project from default projects before deleting it',
);

describe('projectDeleteUtils.describeFailures', () => {
  it.each([
    {
      name: 'shows the server 4xx message as the reason',
      failures: [failure('Alpha', httpError(409, 'Project is busy'))],
      expected: "Alpha couldn't be deleted. Project is busy.",
    },
    {
      name: 'ignores the message of a server 5xx error',
      failures: [failure('Alpha', httpError(500, 'database exploded'))],
      expected: "Alpha couldn't be deleted.",
    },
    {
      name: 'names default projects with their shared reason once',
      failures: ['Alpha', 'Beta', 'Gamma'].map((name) =>
        failure(name, defaultProjectError),
      ),
      expected:
        'Alpha, Beta and Gamma are default projects. Remove them in Roles & Access first.',
    },
    {
      name: 'names three of five failed projects, then counts the rest',
      failures: ['Alpha', 'Beta', 'Gamma', 'Delta', 'Epsilon'].map((name) =>
        failure(name),
      ),
      expected: "Alpha, Beta, Gamma and 2 more couldn't be deleted.",
    },
    {
      name: 'gives each project its own reason when reasons differ',
      failures: [
        failure('Alpha', httpError(409, 'Project is busy')),
        failure('Beta'),
        failure('Gamma', httpError(400, 'Name is invalid')),
        failure('Delta'),
      ],
      expected:
        "Alpha: Project is busy. Beta couldn't be deleted. Gamma: Name is invalid. 1 more couldn't be deleted.",
    },
  ])('$name', ({ failures, expected }) => {
    expect(projectDeleteUtils.describeFailures(failures)).toBe(expected);
  });
});
