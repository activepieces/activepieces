import { describe, expect, it } from 'vitest';
import { runChat, runForm } from './helpers';

const files = async (body: Record<string, unknown>) =>
  ((await runChat(body)) as Array<{ files: unknown[] }>)[0].files;

describe('QA edges: chat files', () => {
  it('orders file[10] after file[2] numerically', async () => {
    expect(await files({ chatId: 'c', message: 'm', 'file[10]': 'ten', 'file[2]': 'two' })).toEqual(['two', 'ten']);
  });
  it('flattens array file[0] with string file[1]', async () => {
    expect(await files({ chatId: 'c', message: 'm', 'file[1]': 'c', 'file[0]': ['a', 'b'] })).toEqual(['a', 'b', 'c']);
  });
  it('hosted chat payload (file[i] + chatId + message) still accepted', async () => {
    expect(await files({ chatId: 'c', message: 'm', 'file[0]': { name: 'x' } })).toEqual([{ name: 'x' }]);
  });
});

const toggle = (value: unknown, required = false) =>
  runForm({ inputs: [{ displayName: 'Agree', type: 'toggle', required }], body: { agree: value } });

describe('QA edges: form', () => {
  it.each([[true, true], [false, false], ['ON ', true], [' off', false]])('toggle %j -> %j', async (v, exp) => {
    expect(((await toggle(v)) as Array<Record<string, unknown>>)[0]['agree']).toBe(exp);
  });
  it('rejects garbage toggle', async () => {
    await expect(toggle('maybe')).rejects.toThrow();
  });
  it('hosted form JSON payload (toggle false, optional text/file empty) accepted', async () => {
    const out = (await runForm({
      inputs: [
        { displayName: 'Name', type: 'text', required: true },
        { displayName: 'Agree', type: 'toggle', required: true },
        { displayName: 'Doc', type: 'file', required: false },
      ],
      body: { name: 'Ann', agree: false, doc: '' },
    })) as Array<Record<string, unknown>>;
    expect(out[0]).toMatchObject({ name: 'Ann', agree: false });
  });
  it('required file as empty array is refused', async () => {
    const r = runForm({ inputs: [{ displayName: 'Doc', type: 'file', required: true }], body: { doc: [] } });
    await expect(r).rejects.toThrow('Field Doc is required');
  });
});
