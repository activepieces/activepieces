import { httpClient, HttpMethod } from '@activepieces/pieces-common';

async function convert({ token, quantity, value, inputUnit, outputUnit }: ConvertParams): Promise<unknown> {
  const from = toApiUnit({ quantity, unit: inputUnit });
  const to = toApiUnit({ quantity, unit: outputUnit });
  const response = await httpClient.sendRequest({
    method: HttpMethod.GET,
    url: `https://api.zoo.dev/unit/conversion/${quantity}/${from}/${to}`,
    headers: {
      Authorization: `Bearer ${token}`,
    },
    queryParams: { value: String(value) },
  });
  return response.body;
}

function toApiUnit({ quantity, unit }: { quantity: string; unit: string }): string {
  if (UNSUPPORTED_UNITS[quantity]?.includes(unit)) {
    throw new Error(`Zoo no longer converts "${unit}" for ${quantity}. Open this step and pick another unit.`);
  }
  return API_UNITS[quantity]?.[unit] ?? unit;
}

const API_UNITS: Record<string, Record<string, string>> = {
  angle: { deg: 'degrees', rad: 'radians' },
  current: { A: 'amperes', mA: 'milliamperes' },
  energy: { J: 'joules', kcal: 'kilocalories', Wh: 'watt_hours', kWh: 'kilowatt_hours', BTU: 'btu' },
  force: { N: 'newtons', lbf: 'pounds', dyn: 'dynes' },
  frequency: { Hz: 'hertz', kHz: 'kilohertz', MHz: 'megahertz', GHz: 'gigahertz' },
  power: { W: 'watts', kW: 'kilowatts', hp: 'horsepower' },
  pressure: { Pa: 'pascals', kPa: 'kilopascals', bar: 'bars', atm: 'atmospheres' },
  temperature: { C: 'celsius', F: 'fahrenheit', K: 'kelvin' },
  torque: { Nm: 'newton_metres', lbft: 'pound_foot' },
  volume: { L: 'l', mL: 'ml', gal: 'usgal', fl_oz: 'usfloz' },
};

const UNSUPPORTED_UNITS: Record<string, string[]> = {
  angle: ['grad'],
  area: ['mi2', 'ha', 'ac'],
  current: ['kA'],
  energy: ['kJ', 'cal'],
  force: ['kN'],
  length: ['km', 'mi'],
  mass: ['mg', 'oz', 't'],
  power: ['MW'],
  torque: ['kgfm'],
};

export const unitConversion = { convert };

type ConvertParams = {
  token: string;
  quantity: string;
  value: number;
  inputUnit: string;
  outputUnit: string;
};
