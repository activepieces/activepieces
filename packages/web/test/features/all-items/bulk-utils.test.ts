import { describe, expect, it } from 'vitest';

import { bulkUtils } from '@/features/all-items/lib/bulk-utils';

describe('bulkUtils.settleAll', () => {
  it('resolves once every task has finished', async () => {
    const finished: string[] = [];
    await bulkUtils.settleAll([
      delay(20).then(() => finished.push('slow')),
      delay(1).then(() => finished.push('fast')),
    ]);

    expect(finished.sort()).toEqual(['fast', 'slow']);
  });

  it('waits for the slower tasks before rejecting with the first failure', async () => {
    const finished: string[] = [];
    const failure = new Error('first failure');

    await expect(
      bulkUtils.settleAll([
        Promise.reject(failure),
        delay(20).then(() => finished.push('slow write')),
      ]),
    ).rejects.toBe(failure);
    expect(finished).toEqual(['slow write']);
  });
});

describe('bulkUtils.uniqueExportNames', () => {
  it('keeps names that are already unique', () => {
    expect(
      bulkUtils.uniqueExportNames([
        { id: 't1', name: 'Customers', projectName: 'Sales' },
        { id: 't2', name: 'Leads', projectName: 'Sales' },
      ]),
    ).toEqual(['Customers', 'Leads']);
  });

  it('adds the project to names shared across projects', () => {
    expect(
      bulkUtils.uniqueExportNames([
        { id: 't1', name: 'Customers', projectName: 'Sales' },
        { id: 't2', name: 'Customers', projectName: 'Support' },
        { id: 't3', name: 'Leads', projectName: 'Sales' },
      ]),
    ).toEqual(['Customers (Sales)', 'Customers (Support)', 'Leads']);
  });

  it('treats names that differ only in case as the same file name', () => {
    expect(
      bulkUtils.uniqueExportNames([
        { id: 't1', name: 'Customers', projectName: 'Sales' },
        { id: 't2', name: 'customers', projectName: 'Support' },
      ]),
    ).toEqual(['Customers (Sales)', 'customers (Support)']);
  });

  it('keeps every entry at the top of the archive when a name has slashes', () => {
    expect(
      bulkUtils.uniqueExportNames([
        { id: 't1', name: 'Sales/Customers', projectName: 'Sales' },
        { id: 't2', name: 'Sales-Customers', projectName: 'Support' },
        { id: 't3', name: 'Back\\up', projectName: 'Sales' },
      ]),
    ).toEqual([
      'Sales-Customers (Sales)',
      'Sales-Customers (Support)',
      'Back-up',
    ]);
  });

  it('never returns two names that collide, even when a renamed name matches an existing one', () => {
    const names = bulkUtils.uniqueExportNames([
      { id: 't1', name: 'Customers', projectName: 'Sales' },
      { id: 't2', name: 'Customers', projectName: 'Support' },
      { id: 't3', name: 'Customers (Sales)', projectName: 'Ops' },
      { id: 't4', name: 'CUSTOMERS (sales)', projectName: 'Ops' },
    ]);

    expect(new Set(names.map((name) => name.toLowerCase())).size).toBe(4);
  });

  it('adds the table id when the same name repeats inside one project', () => {
    expect(
      bulkUtils.uniqueExportNames([
        { id: 'abcdef123', name: 'Customers', projectName: 'Sales' },
        { id: 'uvwxyz456', name: 'Customers', projectName: 'Sales' },
        { id: 't3', name: 'Customers', projectName: 'Support' },
      ]),
    ).toEqual([
      'Customers (Sales, abcdef123)',
      'Customers (Sales, uvwxyz456)',
      'Customers (Support)',
    ]);
  });
});

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
