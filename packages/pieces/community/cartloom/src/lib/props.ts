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
  } catch {
    return disabledDropdown("Couldn't load products. Check your connection.");
  }
}

function disabledDropdown(placeholder: string) {
  return {
    options: [],
    disabled: true,
    placeholder,
  };
}
