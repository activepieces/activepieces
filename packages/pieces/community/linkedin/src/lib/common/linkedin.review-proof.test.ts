import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = path.resolve(__dirname, '../../../../../../..');
const PIECE_NAME = '@activepieces/piece-linkedin';
const FIXED_VERSION = JSON.parse(
  readFileSync(path.resolve(__dirname, '../../../package.json'), 'utf-8')
).version as string;
const BROKEN_VERSIONS = ['0.6.0', '0.6.1', '0.6.2', '0.6.3', '0.6.4', '0.6.5', '0.6.6'];

describe('saved LinkedIn steps reach the fixed build (GIT-2127)', () => {
  it('some flow migration or upgrade-register entry moves linkedin 0.6.0-0.6.6 to the fixed version', () => {
    const register: {
      pieces: Record<string, Record<string, { target: string }>>;
    } = JSON.parse(
      readFileSync(
        path.join(REPO_ROOT, 'packages/server/api/src/assets/piece-upgrade-register.json'),
        'utf-8'
      )
    );
    const registerEntries = register.pieces[PIECE_NAME] ?? {};
    const movedByRegister = new Set(
      Object.entries(registerEntries)
        .filter(([, entry]) => entry.target === FIXED_VERSION)
        .map(([source]) => source)
    );

    const migrationsDir = path.join(
      REPO_ROOT,
      'packages/server/api/src/app/flows/flow-version/migrations'
    );
    const registeredMigrations = readFileSync(path.join(migrationsDir, 'index.ts'), 'utf-8');
    const linkedinMigrations = readdirSync(migrationsDir)
      .filter((file) => file.startsWith('migrate-'))
      .filter((file) => registeredMigrations.includes(`'./${file.replace(/\.ts$/, '')}'`))
      .map((file) => readFileSync(path.join(migrationsDir, file), 'utf-8'))
      .filter((source) => source.includes(PIECE_NAME) && source.includes(`'${FIXED_VERSION}'`));
    const movedByMigration = new Set(
      BROKEN_VERSIONS.filter((version) =>
        linkedinMigrations.some((source) => source.includes(`'${version}'`))
      )
    );

    const notMoved = BROKEN_VERSIONS.filter(
      (version) => !movedByRegister.has(version) && !movedByMigration.has(version)
    );
    expect(
      notMoved,
      `register linkedin source versions: ${Object.keys(registerEntries).join(',')} | registered migrations mentioning linkedin: ${linkedinMigrations.length}`
    ).toEqual([]);
  });
});
