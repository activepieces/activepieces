import { httpClient } from '@activepieces/pieces-common';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { unitConversion } from '../src/lib/common/unit-conversion';

beforeEach(() => {
  vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 200, headers: {}, body: { output: 1 } });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('unitConversion.convert', () => {
  test('maps a saved option value to the Zoo unit name', async () => {
    const result = await unitConversion.convert({ token: 't', quantity: 'volume', value: 2, inputUnit: 'gal', outputUnit: 'mL' });

    expect(result).toEqual({ output: 1 });
    expect(httpClient.sendRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        url: 'https://api.zoo.dev/unit/conversion/volume/usgal/ml',
        headers: { Authorization: 'Bearer t' },
        queryParams: { value: '2' },
      })
    );
  });

  test('passes a Zoo unit name through unchanged', async () => {
    await unitConversion.convert({ token: 't', quantity: 'temperature', value: 10, inputUnit: 'rankine', outputUnit: 'C' });

    expect(httpClient.sendRequest).toHaveBeenCalledWith(
      expect.objectContaining({ url: 'https://api.zoo.dev/unit/conversion/temperature/rankine/celsius' })
    );
  });

  test('throws for a removed unit without sending a request', async () => {
    await expect(
      unitConversion.convert({ token: 't', quantity: 'length', value: 1, inputUnit: 'm', outputUnit: 'km' })
    ).rejects.toThrow('Zoo no longer converts "km" for length. Open this step and pick another unit.');

    expect(httpClient.sendRequest).not.toHaveBeenCalled();
  });

  test('sends a value of 0', async () => {
    await unitConversion.convert({ token: 't', quantity: 'mass', value: 0, inputUnit: 'kg', outputUnit: 'lb' });

    expect(httpClient.sendRequest).toHaveBeenCalledWith(expect.objectContaining({ queryParams: { value: '0' } }));
  });
});
