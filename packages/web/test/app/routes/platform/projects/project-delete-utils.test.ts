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

describe('projectDeleteUtils.describeFailures', () => {
  it('names a single failed project', () => {
    expect(projectDeleteUtils.describeFailures([failure('Alpha')])).toBe(
      "Alpha couldn't be deleted.",
    );
  });

  it('shows the server 4xx message as the reason', () => {
    expect(
      projectDeleteUtils.describeFailures([
        failure('Alpha', httpError(409, 'Project is busy')),
      ]),
    ).toBe("Alpha couldn't be deleted. Project is busy.");
  });

  it('names all three failed projects with a shared reason once', () => {
    const error = httpError(
      400,
      'Remove this project from default projects before deleting it',
    );
    expect(
      projectDeleteUtils.describeFailures([
        failure('Alpha', error),
        failure('Beta', error),
        failure('Gamma', error),
      ]),
    ).toBe(
      'Alpha, Beta and Gamma are default projects. Remove them in Roles & Access first.',
    );
  });

  it('names a single default project', () => {
    expect(
      projectDeleteUtils.describeFailures([
        failure(
          'Alpha',
          httpError(
            400,
            'Remove this project from default projects before deleting it',
          ),
        ),
      ]),
    ).toBe('Alpha is a default project. Remove it in Roles & Access first.');
  });

  it('counts default projects beyond the third', () => {
    const error = httpError(
      400,
      'Remove this project from default projects before deleting it',
    );
    expect(
      projectDeleteUtils.describeFailures(
        ['Alpha', 'Beta', 'Gamma', 'Delta', 'Epsilon'].map((name) =>
          failure(name, error),
        ),
      ),
    ).toBe(
      'Alpha, Beta, Gamma and 2 more are default projects. Remove them in Roles & Access first.',
    );
  });

  it('names three of five failed projects, then counts the rest', () => {
    expect(
      projectDeleteUtils.describeFailures([
        failure('Alpha'),
        failure('Beta'),
        failure('Gamma'),
        failure('Delta'),
        failure('Epsilon'),
      ]),
    ).toBe("Alpha, Beta, Gamma and 2 more couldn't be deleted.");
  });

  it('drops the shared reason when an unnamed failure has another reason', () => {
    const error = httpError(409, 'Project is busy');
    expect(
      projectDeleteUtils.describeFailures([
        failure('Alpha', error),
        failure('Beta', error),
        failure('Gamma', error),
        failure('Delta'),
      ]),
    ).toBe(
      "Alpha: Project is busy. Beta: Project is busy. Gamma: Project is busy. 1 more couldn't be deleted.",
    );
  });

  it('gives each project its own reason when reasons differ', () => {
    expect(
      projectDeleteUtils.describeFailures([
        failure('Alpha', httpError(409, 'Project is busy')),
        failure('Beta'),
        failure('Gamma', httpError(400, 'Name is invalid')),
        failure('Delta'),
      ]),
    ).toBe(
      "Alpha: Project is busy. Beta couldn't be deleted. Gamma: Name is invalid. 1 more couldn't be deleted.",
    );
  });

  it('ignores the message of a server 5xx error', () => {
    expect(
      projectDeleteUtils.describeFailures([
        failure('Alpha', httpError(500, 'database exploded')),
      ]),
    ).toBe("Alpha couldn't be deleted.");
  });
});
