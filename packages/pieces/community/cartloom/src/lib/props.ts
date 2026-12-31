import { HttpError } from '@activepieces/pieces-common';
import { CartloomAuthType } from './auth';
import { getProducts } from './api';

export async function buildProductsDropdown(auth: CartloomAuthType | undefined) {
  if (!auth) {
    return disabledDropdown('Connect your account first.');
  }
  try {
    const response = await getProducts(auth);
    const options = response.data
      .filter((product) => product?.pid)
      .map((product) => {
        return { label: product.name, value: product.pid };
      });
    if (options.length === 0) {
      return { options, placeholder: 'No products found.' };
    }
    return {
      options: options,
    };
  } catch (error) {
    return disabledDropdown(loadErrorMessage(error));
  }
}

function loadErrorMessage(error: unknown): string {
  if (!(error instanceof HttpError)) {
    return "Couldn't load products.";
  }
  const { status, body } = error.response;
  if (status === 401 || status === 403) {
    return "Couldn't load products. Check your connection.";
  }
  if (status === 429) {
    return "Couldn't load products. Too many requests: wait a moment and try again.";
  }
  const reason = vendorMessage(body);
  return reason
    ? `Couldn't load products. Cartloom said: ${reason}`
    : "Couldn't load products.";
}

function vendorMessage(body: unknown): string | undefined {
  if (typeof body !== 'object' || body === null) {
    return undefined;
  }
  const candidates = [
    'error' in body ? body.error : undefined,
    'message' in body ? body.message : undefined,
  ];
  return candidates.find(
    (value): value is string => typeof value === 'string' && value !== ''
  );
}

function disabledDropdown(placeholder: string) {
  return {
    options: [],
    disabled: true,
    placeholder,
  };
}
