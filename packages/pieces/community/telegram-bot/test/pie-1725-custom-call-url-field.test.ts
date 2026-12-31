import { afterEach, describe, expect, test, vi } from 'vitest';
import { action, auth, BOT_TOKEN, run, stubTelegram } from './helpers';

const urlField = (context: Record<string, unknown>) =>
  action('custom_api_call').props.url.props(context, {});

const calledUrl = async (url: string) => {
  const requests = stubTelegram();
  await run({
    name: 'custom_api_call',
    props: { method: 'GET', url: { url }, headers: {}, queryParams: {} },
  });
  return requests[0].url;
};

afterEach(() => vi.unstubAllGlobals());

describe('PIE-1725 Custom API Call URL field', () => {
  test('the URL field shows a fixed help text', async () => {
    const { url } = await urlField({ auth: auth() });
    expect(url.description).toBe('A Bot API method such as /getMe or /sendMessage.');
    expect(url.placeholder).toBe('/getMe');
  });

  test('the URL field starts empty', async () => {
    const { url } = await urlField({ auth: auth() });
    expect(url.defaultValue).toBe('');
  });

  test('the form is the same with and without a connection', async () => {
    const selected = JSON.stringify(await urlField({ auth: auth() }));
    expect(selected === JSON.stringify(await urlField({}))).toBe(true);
  });

  test('a relative path calls the connected bot', async () => {
    expect(await calledUrl('/getMe')).toBe(`https://api.telegram.org/bot${BOT_TOKEN}/getMe`);
  });

  test('a saved full URL is called as it is', async () => {
    expect(await calledUrl('https://api.telegram.org/bot9:OTHER/getMe')).toBe(
      'https://api.telegram.org/bot9:OTHER/getMe'
    );
  });
});
