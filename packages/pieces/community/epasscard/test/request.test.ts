import { HttpMethod } from '@activepieces/pieces-common';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { epassCardErrorMessages } from '../src/lib/common/error-messages';
import { EpassCardRequestError, epassCardRequest } from '../src/lib/common/request';
import { testHelpers } from './helpers';

const TEST_API_KEY = 'test-key-not-real';
const TEST_URL = 'https://dev-api.epasscard.com/api/public/v1/get-user-data';

afterEach(() => vi.unstubAllGlobals());

async function sendAndCatch({
  requestContext,
  passReference,
}: {
  requestContext?: 'flow-run' | 'hook-subscribe' | 'hook-unsubscribe';
  passReference?: string;
}): Promise<EpassCardRequestError> {
  try {
    await epassCardRequest.send({
      apiKey: TEST_API_KEY,
      method: HttpMethod.GET,
      url: TEST_URL,
      requestContext,
      passReference,
    });
  } catch (error) {
    if (error instanceof EpassCardRequestError) {
      return error;
    }
    throw error;
  }
  throw new Error('the request was expected to fail');
}

describe('success', () => {
  test('sends the key, origin and user agent on every request', async () => {
    const { calls } = testHelpers.stubFetch({ status: 200, bodyText: '{"status":200}' });
    const response = await epassCardRequest.send({ apiKey: TEST_API_KEY, method: HttpMethod.GET, url: TEST_URL });
    expect(response).toEqual({ status: 200, isNotFound: false, body: { status: 200 } });
    expect(calls[0].headers.get('x-api-key')).toBe(TEST_API_KEY);
    expect(calls[0].headers.get('x-request-origin')).toBe('https://cloud.activepieces.com');
    expect(calls[0].headers.get('user-agent')).toBe('EpassCard-Activepieces/0.0.1');
  });

  test('returns an empty body as null', async () => {
    testHelpers.stubFetch({ status: 204, bodyText: '' });
    const response = await epassCardRequest.send({ apiKey: TEST_API_KEY, method: HttpMethod.DELETE, url: TEST_URL });
    expect(response.body).toBeNull();
  });

  test('removes empty values from the body and keeps 0 and false', async () => {
    const { calls } = testHelpers.stubFetch({ status: 200, bodyText: '{}' });
    await epassCardRequest.send({
      apiKey: TEST_API_KEY,
      method: HttpMethod.POST,
      url: TEST_URL,
      body: { count: 0, isActive: false, note: '', owner: null, tags: [], nested: { empty: '' } },
    });
    expect(JSON.parse(calls[0].body ?? '{}')).toEqual({ count: 0, isActive: false });
  });

  test('removes empty query values and sends the rest', async () => {
    const { calls } = testHelpers.stubFetch({ status: 200, bodyText: '{}' });
    await epassCardRequest.send({
      apiKey: TEST_API_KEY,
      method: HttpMethod.GET,
      url: TEST_URL,
      queryParams: { page: 2, type: '', templateUid: undefined, isActive: false },
    });
    expect(new URL(calls[0].url).search).toBe('?page=2&isActive=false');
  });
});

describe('removeEmptyValues', () => {
  test('cleans at any depth and keeps 0, false and real text', () => {
    const cleaned = epassCardRequest.removeEmptyValues({
      fields: [
        { uid: 'a', value: 'Test Holder' },
        { uid: 'b', value: '   ' },
        { uid: 'c', value: 0 },
        { uid: 'd', value: false },
        { uid: 'e', value: [] },
      ],
      customer: { name: 'Test Holder', email: null },
    });
    expect(cleaned).toEqual({
      fields: [
        { uid: 'a', value: 'Test Holder' },
        { uid: 'b' },
        { uid: 'c', value: 0 },
        { uid: 'd', value: false },
        { uid: 'e' },
      ],
      customer: { name: 'Test Holder' },
    });
  });

  test('keeps dates untouched', () => {
    const moment = new Date('2026-12-30T08:00:00.000Z');
    expect(epassCardRequest.removeEmptyValues({ moment })).toEqual({ moment });
  });
});

describe('error mapping', () => {
  test.each([
    ['error-401.json', 401, epassCardErrorMessages.invalidApiKey],
    ['error-403-origin.json', 403, epassCardErrorMessages.originNotAllowed],
    ['error-429.json', 429, epassCardErrorMessages.rateLimited],
    ['error-409-milestone-choice.json', 409, epassCardErrorMessages.milestoneChoiceRequired],
    ['error-400-already-stamped.json', 400, epassCardErrorMessages.alreadyStamped],
    ['error-400-no-open-checkpoint.json', 400, epassCardErrorMessages.noOpenCheckpoint],
    ['error-400-unstamp-locked.json', 400, epassCardErrorMessages.unstampLocked],
    ['hook-subscribe-503.json', 503, epassCardErrorMessages.serverErrorInRun],
    ['push-422.json', 422, 'No registered devices for this pass audience'],
    ['search-404-field.json', 404, 'Field not found on this template'],
  ])('%s answers %s', async (fixtureName, status, expectedMessage) => {
    testHelpers.stubFetch({ status, bodyText: testHelpers.readFixture(fixtureName) });
    const error = await sendAndCatch({});
    expect(error.message).toBe(expectedMessage);
    expect(error.status).toBe(status);
  });

  test('another 403 shows the API message and the key hint', async () => {
    testHelpers.stubFetch({ status: 403, bodyText: testHelpers.readFixture('error-403.json') });
    const error = await sendAndCatch({});
    expect(error.message).toBe(
      epassCardErrorMessages.refusedRequest({ apiMessage: 'This template does not belong to your organization' }),
    );
  });

  test('a 403 firewall page shows the firewall text and never the page', async () => {
    testHelpers.stubFetch({
      status: 403,
      bodyText: testHelpers.readFixture('error-403-firewall.html'),
      contentType: 'text/html',
    });
    const error = await sendAndCatch({});
    expect(error.message).toBe(epassCardErrorMessages.firewall);
    expect(error.message).not.toContain('<html');
  });

  test('a 403 without details still names the key hint', async () => {
    testHelpers.stubFetch({ status: 403, bodyText: '{}' });
    const error = await sendAndCatch({});
    expect(error.message).toBe(
      epassCardErrorMessages.refusedRequest({ apiMessage: epassCardErrorMessages.noDetails }),
    );
  });

  test('a 400 lists each string error on its own line', async () => {
    testHelpers.stubFetch({ status: 400, bodyText: testHelpers.readFixture('create-pass-400-errors.json') });
    const error = await sendAndCatch({});
    expect(error.message).toBe(
      'Validation failed\nfields[0].uid is required\nfields[2]: unknown key "name"',
    );
  });

  test('a 400 lists object errors by message, or by field when there is no message', async () => {
    testHelpers.stubFetch({ status: 400, bodyText: testHelpers.readFixture('create-pass-400-errors-objects.json') });
    const error = await sendAndCatch({});
    expect(error.message).toBe('Validation failed\nfields must contain at least one item\nfields[0].uid');
  });

  test('an ambiguous pass names the value the user gave', async () => {
    testHelpers.stubFetch({ status: 409, bodyText: testHelpers.readFixture('error-409-ambiguous-pass.json') });
    const error = await sendAndCatch({ passReference: 'C-TEST-1' });
    expect(error.message).toBe(epassCardErrorMessages.ambiguousPass({ pass: 'C-TEST-1' }));
    expect(error.code).toBe('AMBIGUOUS_PASS');
  });

  test('another 409 shows the API message', async () => {
    testHelpers.stubFetch({ status: 409, bodyText: testHelpers.readFixture('hook-subscribe-409.json') });
    const error = await sendAndCatch({});
    expect(error.message).toBe('This organization already has 100 API hooks');
  });

  test('a 409 while subscribing a hook shows the hook limit text', async () => {
    testHelpers.stubFetch({ status: 409, bodyText: testHelpers.readFixture('hook-subscribe-409.json') });
    const error = await sendAndCatch({ requestContext: 'hook-subscribe' });
    expect(error.message).toBe(epassCardErrorMessages.hookLimitReached);
  });

  test('a 503 while subscribing a hook shows the instant trigger text', async () => {
    testHelpers.stubFetch({ status: 503, bodyText: testHelpers.readFixture('hook-subscribe-503.json') });
    const error = await sendAndCatch({ requestContext: 'hook-subscribe' });
    expect(error.message).toBe(epassCardErrorMessages.instantTriggersUnavailable);
  });

  test('a plain text 404 shows the text', async () => {
    testHelpers.stubFetch({
      status: 404,
      bodyText: testHelpers.readFixture('update-pass-404.txt'),
      contentType: 'text/plain',
    });
    const error = await sendAndCatch({});
    expect(error.message).toBe('Pass not found');
  });

  test('a plain text 500 shows the run text', async () => {
    testHelpers.stubFetch({
      status: 500,
      bodyText: testHelpers.readFixture('update-pass-500.txt'),
      contentType: 'text/plain',
    });
    const error = await sendAndCatch({});
    expect(error.message).toBe(epassCardErrorMessages.serverErrorInRun);
  });

  test('a server error while turning a flow on or off shows the toggle text', async () => {
    testHelpers.stubFetch({ status: 500, bodyText: 'Internal server error', contentType: 'text/plain' });
    const error = await sendAndCatch({ requestContext: 'hook-unsubscribe' });
    expect(error.message).toBe(epassCardErrorMessages.serverErrorOnToggle);
  });

  test('a network failure shows the run text', async () => {
    testHelpers.stubFetchNetworkFailure();
    const error = await sendAndCatch({});
    expect(error.message).toBe(epassCardErrorMessages.serverErrorInRun);
    expect(error.status).toBe(0);
  });

  test('a 404 is a normal answer when the caller allows it', async () => {
    testHelpers.stubFetch({ status: 404, bodyText: '{"status":404,"message":"gone"}' });
    const response = await epassCardRequest.send({
      apiKey: TEST_API_KEY,
      method: HttpMethod.DELETE,
      url: TEST_URL,
      isNotFoundAllowed: true,
    });
    expect(response).toEqual({ status: 404, isNotFound: true, body: null });
  });

  test('an error message never contains the API key', async () => {
    testHelpers.stubFetch({ status: 401, bodyText: testHelpers.readFixture('error-401.json') });
    const error = await sendAndCatch({});
    expect(error.message).not.toContain(TEST_API_KEY);
  });
});
