import { afterEach, describe, expect, test, vi } from 'vitest';
import { createNewBoard } from '../src/lib/actions/create-new-board';
import { createPin } from '../src/lib/actions/create-pin';
import { getBoard } from '../src/lib/actions/get-board';
import { updateBoard } from '../src/lib/actions/update-board';
import { updateBoardDetails } from '../src/lib/actions/update-board-details';
import { pinterestAuth } from '../src/lib/common/auth';
import { pinInput } from './pin-input';
import { pinterestTest } from './pinterest-test-helpers';

const NEW_CONNECTION = /add a new Pinterest connection/;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
describe('PIE-1690 secret boards', () => {
  test('a new connection asks for the right to write secret boards and Pins', () => {
    expect(pinterestAuth.scope).toEqual([
      'ads:read',
      'boards:read',
      'boards:write',
      'boards:read_secret',
      'boards:write_secret',
      'pins:read',
      'pins:write',
      'pins:read_secret',
      'pins:write_secret',
      'user_accounts:read',
    ]);
  });

  test('both agent actions offer Secret and send it', async () => {
    const calls = pinterestTest.mockPinterest(() => ({ body: { id: '1' } }));
    await createNewBoard.run(
      pinterestTest.actionContext({ action: createNewBoard, propsValue: { name: 'Plans', description: undefined, privacy: 'SECRET' } })
    );
    await updateSecret();
    expect(calls.map(({ method, body }) => ({ method, body }))).toEqual([
      { method: 'POST', body: { name: 'Plans', privacy: 'SECRET' } },
      { method: 'PATCH', body: { privacy: 'SECRET' } },
    ]);
    for (const { props } of [createNewBoard, updateBoardDetails]) {
      expect(props.privacy.options.options.map(({ value }) => value)).toContain('SECRET');
      expect(props.privacy.description).not.toMatch(/cannot/);
    }
  });

  test('a refusal keeps the reason Pinterest gives and says what to do', async () => {
    refuse({ status: 403, message: 'You are not permitted to access that resource.' });
    await expect(updateSecret()).rejects.toThrow(/You are not permitted to access that resource\./);
    await expect(updateSecret()).rejects.toThrow(NEW_CONNECTION);
    await expect(
      updateBoard.run(
        pinterestTest.actionContext({
          action: updateBoard,
          propsValue: { board_id: '1', ad_account_id: undefined, empty_fields_info: undefined, name: undefined, description: undefined, privacy: 'SECRET' },
        })
      )
    ).rejects.toThrow(NEW_CONNECTION);
    await expect(createPin.run(pinterestTest.actionContext({ action: createPin, propsValue: pinInput }))).rejects.toThrow(NEW_CONNECTION);
  });

  test('a missing secret right is recognised whatever the status', async () => {
    refuse({ status: 401, message: "Authorization failed. Missing: ['boards:write_secret']" });
    await expect(updateSecret()).rejects.toThrow(NEW_CONNECTION);
  });

  test.each([401, 403])('a missing secret right with status %i gives one instruction', async (status) => {
    refuse({ status, message: "Authorization failed. Missing: ['boards:write_secret']" });
    await expect(updateSecret()).rejects.toThrow(
      new Error(
        "Failed to update board: Access Denied: This Pinterest connection can't change secret boards or their Pins. To fix this, add a new Pinterest connection and pick it in this step. Reconnecting this one does not help. Pinterest said: Authorization failed. Missing: ['boards:write_secret']"
      )
    );
  });

  test('an expired token on a write only asks to reconnect', async () => {
    refuse({ status: 401, message: 'Authentication failed.' });
    await expect(updateSecret()).rejects.toThrow(
      new Error(
        'Failed to update board: Authentication Failed: Your Pinterest access token is invalid or expired. Please reconnect your Pinterest account. Pinterest said: Authentication failed.'
      )
    );
  });

  test('reading a board does not talk about a new connection', async () => {
    refuse({ status: 403, message: 'Nope.' });
    const error = await readError();
    expect(error).toMatch(/Pinterest said: Nope\./);
    expect(error).not.toMatch(NEW_CONNECTION);
  });
});

describe('PIE-1690 class: the reason Pinterest gives is kept', () => {
  test.each([400, 401, 403, 404, 409, 429, 500, 502, 503])('for status %i', async (status) => {
    refuse({ status, message: 'The vendor reason.' });
    expect(await readError()).toMatch(/The vendor reason\./);
  });

  test('a body without a reason keeps the general text', async () => {
    pinterestTest.mockPinterest(() => ({ status: 502, body: '<html>Bad gateway</html>' }));
    expect(await readError()).toBe("Bad Gateway: Pinterest's servers are temporarily unavailable. Please try again later.");
  });

  test('a token inside the reason is not shown', async () => {
    refuse({ status: 401, message: `Token ${pinterestTest.auth.access_token} is invalid` });
    const error = await readError();
    expect(error).toContain('Token [redacted] is invalid');
    expect(error).not.toContain(pinterestTest.auth.access_token);
  });
});

function refuse({ status, message }: { status: number; message: string }) {
  pinterestTest.mockPinterest(() => ({ status, body: { code: 29, message } }));
}

function updateSecret() {
  return updateBoardDetails.run(
    pinterestTest.actionContext({
      action: updateBoardDetails,
      propsValue: { board_id: '1', name: undefined, description: undefined, privacy: 'SECRET' },
    })
  );
}

async function readError(): Promise<string> {
  try {
    await getBoard.run(pinterestTest.actionContext({ action: getBoard, propsValue: { board_id: '1' } }));
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  throw new Error('expected the step to fail');
}
