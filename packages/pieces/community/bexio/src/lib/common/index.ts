import { BexioTax } from './types';

export const bexioCommon = {
  baseUrl: 'https://api.bexio.com',
  api_version: '3.0',
  taxLabel,
};

function taxLabel(tax: BexioTax): string {
  return tax.display_name || `${tax.name} (${tax.value}%)`;
}
