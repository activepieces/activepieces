import { createPiece } from '@activepieces/pieces-framework';
import { abandonedCart } from './lib/triggers/abandoned-cart';
import { cartCreated } from './lib/triggers/cart-created';
import { customerAddressCreated } from './lib/triggers/customer-address-created';
import { customerAddressUpdated } from './lib/triggers/customer-address-updated';
import { customerCreated } from './lib/triggers/customer-created';
import { customerUpdated } from './lib/triggers/customer-updated';
import { orderCreated } from './lib/triggers/order-created';
import { orderUpdated } from './lib/triggers/order-updated';
import { orderStatusUpdated } from './lib/triggers/order-status-updated';
import { productCreated } from './lib/triggers/product-created';
import { shipmentCreated } from './lib/triggers/shipment-created';
import { createCustomer } from './lib/actions/create-customer';
import { bigcommerceAuth } from './lib/common/auth';
import { createAProduct } from './lib/actions/create-a-product';
import { updateAProduct } from './lib/actions/update-a-product';
import { deleteAProduct } from './lib/actions/delete-a-product';
import { getOrder } from './lib/actions/get-order';
import { listOrders } from './lib/actions/list-orders';
import { listCategories } from './lib/actions/list-categories';
import { createBlogPost } from './lib/actions/create-blog-post';
import { createCustomerAddress } from './lib/actions/create-customer-address';
import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { GET_BASE_URL, mayReceiveToken } from './lib/common/constants';
import { searchCustomer } from './lib/actions/search-customer';
import { searchProduct } from './lib/actions/search-product';
import { searchCustomerAddress } from './lib/actions/search-customer-address';
import { findOrCreateCustomer } from './lib/actions/find-or-create-customer';
import { findOrCreateProduct } from './lib/actions/find-or-create-product';
import { findOrCreateCustomersAddress } from './lib/actions/find-or-create-customers-address';
import { createBlogPostAi } from './lib/actions/create-blog-post-ai';
import { createCustomerAddressAi } from './lib/actions/create-customer-address-ai';
import { searchCustomerAddressAi } from './lib/actions/search-customer-address-ai';
import { findOrCreateCustomersAddressAi } from './lib/actions/find-or-create-customers-address-ai';
import { getCustomer } from './lib/actions/get-customer';
import { getProduct } from './lib/actions/get-product';
import { listBrands } from './lib/actions/list-brands';
import { listOrderStatuses } from './lib/actions/list-order-statuses';
import { listOrderProducts } from './lib/actions/list-order-products';
import { updateOrderStatus } from './lib/actions/update-order-status';

export const bigcommerce = createPiece({
  displayName: 'BigCommerce',
  description:
    'BigCommerce is a leading e-commerce platform that enables businesses to create and manage online stores.',
  auth: bigcommerceAuth,
  minimumSupportedRelease: '0.88.2',
  logoUrl: 'https://cdn.activepieces.com/pieces/bigcommerce.png',
  authors: ['gs03-dev', 'sanket-a11y', 'Angelebeats', 'OdaiAhmed99'],
  actions: [
    createCustomer,
    createAProduct,
    updateAProduct,
    deleteAProduct,
    getOrder,
    listOrders,
    listCategories,
    createBlogPost,
    createCustomerAddress,
    searchCustomer,
    searchProduct,
    searchCustomerAddress,
    findOrCreateCustomer,
    findOrCreateProduct,
    findOrCreateCustomersAddress,
    createBlogPostAi,
    createCustomerAddressAi,
    searchCustomerAddressAi,
    findOrCreateCustomersAddressAi,
    getCustomer,
    getProduct,
    listBrands,
    listOrderStatuses,
    listOrderProducts,
    updateOrderStatus,
    createCustomApiCallAction({
      auth: bigcommerceAuth,
      baseUrl: (auth) => (auth ? GET_BASE_URL(auth.props.storeHash) : ''),
      props: {
        headers: {
          description: 'Your access token is added only to https addresses on bigcommerce.com.',
        },
      },
      authMapping: async (auth, propsValue) => ({
        ...(mayReceiveToken(propsValue['url']?.['url']) ? { 'X-Auth-Token': auth.props.accessToken.trim() } : {}),
        'Content-Type': 'application/json',
        Accept: 'application/json',
      }),
    }),
  ],
  triggers: [
    abandonedCart,
    cartCreated,
    customerAddressCreated,
    customerAddressUpdated,
    customerCreated,
    customerUpdated,
    orderCreated,
    orderUpdated,
    orderStatusUpdated,
    productCreated,
    shipmentCreated,
  ],
});
