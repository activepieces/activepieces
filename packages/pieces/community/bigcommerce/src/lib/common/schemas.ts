import { OutputSchema, OutputSchemaField } from '@activepieces/pieces-framework';

const paginationField: OutputSchemaField = {
  key: 'meta',
  label: 'Meta',
  children: [
    {
      key: 'pagination',
      label: 'Pagination',
      children: [
        { key: 'total', label: 'Total Results', format: 'number' },
        { key: 'count', label: 'Results on This Page', format: 'number' },
        { key: 'per_page', label: 'Per Page', format: 'number' },
        { key: 'current_page', label: 'Current Page', format: 'number' },
        { key: 'total_pages', label: 'Total Pages', format: 'number' },
        { key: 'links', label: 'Page Links' },
        { key: 'too_many', label: 'Too Many Results to Count', format: 'boolean' },
      ],
    },
  ],
};

const partialFailureField: OutputSchemaField = { key: 'partial_failure', label: 'Values Not Saved' };

const customerFields: OutputSchemaField[] = [
  { key: 'id', label: 'Customer ID' },
  { key: 'email', label: 'Email', format: 'email' },
  { key: 'first_name', label: 'First Name' },
  { key: 'last_name', label: 'Last Name' },
  { key: 'company', label: 'Company' },
  { key: 'phone', label: 'Phone' },
  { key: 'notes', label: 'Notes' },
  { key: 'customer_group_id', label: 'Customer Group ID' },
  { key: 'date_created', label: 'Date Created', format: 'datetime' },
  { key: 'date_modified', label: 'Date Modified', format: 'datetime' },
  { key: 'accepts_product_review_abandoned_cart_emails', label: 'Accepts Product Review Abandoned Cart Emails', format: 'boolean' },
  { key: 'address_count', label: 'Address Count', format: 'number' },
  { key: 'attribute_count', label: 'Attribute Count', format: 'number' },
  { key: 'authentication', label: 'Authentication' },
  { key: 'channel_ids', label: 'Channel IDs' },
  { key: 'origin_channel_id', label: 'Origin Channel ID' },
  { key: 'registration_ip_address', label: 'Registration IP Address' },
  { key: 'store_credit_amounts', label: 'Store Credit Amounts', listItems: [{ key: 'amount', label: 'Amount', format: 'number' }] },
  { key: 'tax_exempt_category', label: 'Tax Exempt Category' },
];

const addressFields: OutputSchemaField[] = [
  { key: 'id', label: 'Address ID' },
  { key: 'customer_id', label: 'Customer ID' },
  { key: 'first_name', label: 'First Name' },
  { key: 'last_name', label: 'Last Name' },
  { key: 'company', label: 'Company' },
  { key: 'address1', label: 'Address Line 1' },
  { key: 'address2', label: 'Address Line 2' },
  { key: 'city', label: 'City' },
  { key: 'state_or_province', label: 'State/Province' },
  { key: 'postal_code', label: 'Postal Code' },
  { key: 'country_code', label: 'Country Code' },
  { key: 'country', label: 'Country' },
  { key: 'phone', label: 'Phone' },
  { key: 'address_type', label: 'Address Type' },
];

const productFields: OutputSchemaField[] = [
  { key: 'id', label: 'Product ID' },
  { key: 'name', label: 'Name' },
  { key: 'type', label: 'Type' },
  { key: 'sku', label: 'SKU' },
  { key: 'description', label: 'Description', format: 'html' },
  { key: 'price', label: 'Price', format: 'number' },
  { key: 'sale_price', label: 'Sale Price', format: 'number' },
  { key: 'weight', label: 'Weight', format: 'number' },
  { key: 'brand_id', label: 'Brand ID' },
  { key: 'categories', label: 'Category IDs' },
  { key: 'inventory_level', label: 'Inventory Level', format: 'number' },
  { key: 'is_visible', label: 'Visible', format: 'boolean' },
  { key: 'date_created', label: 'Date Created', format: 'datetime' },
  { key: 'date_modified', label: 'Date Modified', format: 'datetime' },
  { key: 'availability', label: 'Availability' },
  { key: 'availability_description', label: 'Availability Description' },
  { key: 'base_variant_id', label: 'Base Variant ID' },
  { key: 'bin_picking_number', label: 'Bin Picking Number' },
  { key: 'calculated_price', label: 'Calculated Price', format: 'number' },
  { key: 'condition', label: 'Condition' },
  { key: 'cost_price', label: 'Cost Price', format: 'number' },
  { key: 'custom_url', label: 'Custom URL' },
  { key: 'date_last_imported', label: 'Date Last Imported', format: 'datetime' },
  { key: 'depth', label: 'Depth', format: 'number' },
  { key: 'fixed_cost_shipping_price', label: 'Fixed Cost Shipping Price', format: 'number' },
  { key: 'gift_wrapping_options_list', label: 'Gift Wrapping Options List' },
  { key: 'gift_wrapping_options_type', label: 'Gift Wrapping Options Type' },
  { key: 'gtin', label: 'GTIN' },
  { key: 'height', label: 'Height', format: 'number' },
  { key: 'inventory_tracking', label: 'Inventory Tracking' },
  { key: 'inventory_warning_level', label: 'Inventory Warning Level', format: 'number' },
  { key: 'is_condition_shown', label: 'Condition Shown', format: 'boolean' },
  { key: 'is_featured', label: 'Featured', format: 'boolean' },
  { key: 'is_free_shipping', label: 'Free Shipping', format: 'boolean' },
  { key: 'is_preorder_only', label: 'Preorder Only', format: 'boolean' },
  { key: 'is_price_hidden', label: 'Price Hidden', format: 'boolean' },
  { key: 'layout_file', label: 'Layout File' },
  { key: 'map_price', label: 'MAP Price', format: 'number' },
  { key: 'meta_description', label: 'Meta Description' },
  { key: 'meta_keywords', label: 'Meta Keywords' },
  { key: 'mpn', label: 'MPN' },
  { key: 'open_graph_description', label: 'Open Graph Description' },
  { key: 'open_graph_title', label: 'Open Graph Title' },
  { key: 'open_graph_type', label: 'Open Graph Type' },
  { key: 'open_graph_use_image', label: 'Open Graph Use Image', format: 'boolean' },
  { key: 'open_graph_use_meta_description', label: 'Open Graph Use Meta Description', format: 'boolean' },
  { key: 'open_graph_use_product_name', label: 'Open Graph Use Product Name', format: 'boolean' },
  { key: 'option_set_display', label: 'Option Set Display' },
  { key: 'option_set_id', label: 'Option Set ID' },
  { key: 'order_quantity_maximum', label: 'Order Quantity Maximum', format: 'number' },
  { key: 'order_quantity_minimum', label: 'Order Quantity Minimum', format: 'number' },
  { key: 'page_title', label: 'Page Title' },
  { key: 'preorder_message', label: 'Preorder Message' },
  { key: 'preorder_release_date', label: 'Preorder Release Date' },
  { key: 'price_hidden_label', label: 'Price Hidden Label' },
  { key: 'product_tax_code', label: 'Product Tax Code' },
  { key: 'related_products', label: 'Related Products' },
  { key: 'retail_price', label: 'Retail Price', format: 'number' },
  { key: 'reviews_count', label: 'Reviews Count', format: 'number' },
  { key: 'reviews_rating_sum', label: 'Reviews Rating Sum', format: 'number' },
  { key: 'search_keywords', label: 'Search Keywords' },
  { key: 'sort_order', label: 'Sort Order', format: 'number' },
  { key: 'tax_class_id', label: 'Tax Class ID' },
  { key: 'total_sold', label: 'Total Sold', format: 'number' },
  { key: 'upc', label: 'UPC' },
  { key: 'view_count', label: 'View Count', format: 'number' },
  { key: 'warranty', label: 'Warranty' },
  { key: 'width', label: 'Width', format: 'number' },
];

const categoryFields: OutputSchemaField[] = [
  { key: 'id', label: 'Category ID' },
  { key: 'parent_id', label: 'Parent ID' },
  { key: 'name', label: 'Name' },
  { key: 'description', label: 'Description', format: 'html' },
  { key: 'sort_order', label: 'Sort Order', format: 'number' },
  { key: 'is_visible', label: 'Visible', format: 'boolean' },
];

const brandFields: OutputSchemaField[] = [
  { key: 'id', label: 'Brand ID' },
  { key: 'name', label: 'Name' },
  { key: 'page_title', label: 'Page Title' },
  { key: 'image_url', label: 'Image URL', format: 'url' },
];

const orderFields: OutputSchemaField[] = [
  { key: 'id', label: 'Order ID' },
  { key: 'customer_id', label: 'Customer ID' },
  { key: 'status_id', label: 'Status ID' },
  { key: 'status', label: 'Status' },
  { key: 'custom_status', label: 'Custom Status' },
  { key: 'payment_status', label: 'Payment Status' },
  { key: 'payment_method', label: 'Payment Method' },
  { key: 'credit_card_type', label: 'Credit Card Type' },
  { key: 'consignments', label: 'Consignments Link' },
  { key: 'fees', label: 'Fees Link' },
  { key: 'subtotal_inc_tax', label: 'Subtotal (inc. Tax)' },
  { key: 'total_ex_tax', label: 'Total (ex. Tax)' },
  { key: 'total_inc_tax', label: 'Total (inc. Tax)' },
  { key: 'currency_code', label: 'Currency Code' },
  { key: 'items_total', label: 'Items Total', format: 'number' },
  { key: 'date_created', label: 'Date Created' },
  { key: 'date_modified', label: 'Date Modified' },
  { key: 'date_shipped', label: 'Date Shipped' },
  { key: 'customer_message', label: 'Customer Message' },
  { key: 'staff_notes', label: 'Staff Notes' },
  {
    key: 'billing_address',
    label: 'Billing Address',
    children: [
      { key: 'first_name', label: 'First Name' },
      { key: 'last_name', label: 'Last Name' },
      { key: 'company', label: 'Company' },
      { key: 'street_1', label: 'Street 1' },
      { key: 'street_2', label: 'Street 2' },
      { key: 'city', label: 'City' },
      { key: 'state', label: 'State' },
      { key: 'zip', label: 'ZIP' },
      { key: 'country', label: 'Country' },
      { key: 'country_iso2', label: 'Country Code' },
      { key: 'phone', label: 'Phone' },
      { key: 'email', label: 'Email', format: 'email' },
      { key: 'form_fields', label: 'Form Fields' },
    ],
  },
  { key: 'backorder_shipping_expectation_message', label: 'Backorder Shipping Expectation Message' },
  { key: 'base_handling_cost', label: 'Base Handling Cost' },
  { key: 'base_shipping_cost', label: 'Base Shipping Cost' },
  { key: 'base_wrapping_cost', label: 'Base Wrapping Cost' },
  { key: 'cart_id', label: 'Cart ID' },
  { key: 'channel_id', label: 'Channel ID' },
  { key: 'coupon_discount', label: 'Coupon Discount' },
  { key: 'coupons', label: 'Coupons' },
  { key: 'currency_exchange_rate', label: 'Currency Exchange Rate' },
  { key: 'currency_id', label: 'Currency ID' },
  { key: 'customer_locale', label: 'Customer Locale' },
  { key: 'default_currency_code', label: 'Default Currency Code' },
  { key: 'default_currency_id', label: 'Default Currency ID' },
  { key: 'discount_amount', label: 'Discount Amount' },
  { key: 'ebay_order_id', label: 'eBay Order ID' },
  { key: 'external_id', label: 'External ID' },
  { key: 'external_merchant_id', label: 'External Merchant ID' },
  { key: 'external_order_id', label: 'External Order ID' },
  { key: 'external_source', label: 'External Source' },
  { key: 'geoip_country', label: 'GeoIP Country' },
  { key: 'geoip_country_iso2', label: 'GeoIP Country (ISO 2)' },
  { key: 'gift_certificate_amount', label: 'Gift Certificate Amount' },
  { key: 'handling_cost_ex_tax', label: 'Handling Cost (ex. Tax)' },
  { key: 'handling_cost_inc_tax', label: 'Handling Cost (inc. Tax)' },
  { key: 'handling_cost_tax', label: 'Handling Cost Tax' },
  { key: 'handling_cost_tax_class_id', label: 'Handling Cost Tax Class ID' },
  { key: 'ip_address', label: 'IP Address' },
  { key: 'ip_address_v6', label: 'IPv6 Address' },
  { key: 'is_deleted', label: 'Deleted', format: 'boolean' },
  { key: 'is_email_opt_in', label: 'Email Opt-In', format: 'boolean' },
  { key: 'is_tax_inclusive_pricing', label: 'Tax Inclusive Pricing', format: 'boolean' },
  { key: 'items_shipped', label: 'Items Shipped', format: 'number' },
  { key: 'order_is_digital', label: 'Order Is Digital', format: 'boolean' },
  { key: 'order_source', label: 'Order Source' },
  { key: 'payment_provider_id', label: 'Payment Provider ID' },
  { key: 'products', label: 'Products' },
  { key: 'refunded_amount', label: 'Refunded Amount' },
  { key: 'shipping_address_count', label: 'Shipping Address Count', format: 'number' },
  { key: 'shipping_addresses', label: 'Shipping Addresses' },
  { key: 'shipping_cost_ex_tax', label: 'Shipping Cost (ex. Tax)' },
  { key: 'shipping_cost_inc_tax', label: 'Shipping Cost (inc. Tax)' },
  { key: 'shipping_cost_tax', label: 'Shipping Cost Tax' },
  { key: 'shipping_cost_tax_class_id', label: 'Shipping Cost Tax Class ID' },
  { key: 'store_credit_amount', label: 'Store Credit Amount' },
  { key: 'store_default_currency_code', label: 'Store Default Currency Code' },
  { key: 'store_default_to_transactional_exchange_rate', label: 'Exchange Rate to Store Default Currency' },
  { key: 'subtotal_ex_tax', label: 'Subtotal (ex. Tax)' },
  { key: 'subtotal_tax', label: 'Subtotal Tax' },
  { key: 'tax_provider_id', label: 'Tax Provider ID' },
  { key: 'total_tax', label: 'Total Tax' },
  { key: 'wrapping_cost_ex_tax', label: 'Wrapping Cost (ex. Tax)' },
  { key: 'wrapping_cost_inc_tax', label: 'Wrapping Cost (inc. Tax)' },
  { key: 'wrapping_cost_tax', label: 'Wrapping Cost Tax' },
  { key: 'wrapping_cost_tax_class_id', label: 'Wrapping Cost Tax Class ID' },
];

const orderProductFields: OutputSchemaField[] = [
  { key: 'id', label: 'Line Item ID' },
  { key: 'order_id', label: 'Order ID' },
  { key: 'product_id', label: 'Product ID' },
  { key: 'variant_id', label: 'Variant ID' },
  { key: 'name', label: 'Name' },
  { key: 'sku', label: 'SKU' },
  { key: 'quantity', label: 'Quantity', format: 'number' },
  { key: 'base_price', label: 'Base Price' },
  { key: 'price_inc_tax', label: 'Price (inc. Tax)' },
  { key: 'total_inc_tax', label: 'Total (inc. Tax)' },
  { key: 'quantity_shipped', label: 'Quantity Shipped', format: 'number' },
];

const orderStatusFields: OutputSchemaField[] = [
  { key: 'id', label: 'Status ID' },
  { key: 'name', label: 'Name' },
  { key: 'system_label', label: 'System Label' },
  { key: 'custom_label', label: 'Custom Label' },
  { key: 'system_description', label: 'Description' },
  { key: 'order', label: 'Sort Order', format: 'number' },
];

const blogPostFields: OutputSchemaField[] = [
  { key: 'id', label: 'Blog Post ID' },
  { key: 'title', label: 'Title' },
  { key: 'url', label: 'URL' },
  { key: 'preview_url', label: 'Preview URL', format: 'url' },
  { key: 'body', label: 'Body', format: 'html' },
  { key: 'author', label: 'Author' },
  { key: 'tags', label: 'Tags' },
  { key: 'tags_as_string', label: 'Tags as Text' },
  { key: 'preview_code', label: 'Preview Code' },
  { key: 'is_published', label: 'Published', format: 'boolean' },
  { key: 'published_date_iso8601', label: 'Published Date (ISO 8601)', format: 'datetime' },
  {
    key: 'published_date',
    label: 'Published Date',
    children: [
      { key: 'date', label: 'Date' },
      { key: 'timezone', label: 'Time Zone' },
      { key: 'timezone_type', label: 'Time Zone Type' },
    ],
  },
  { key: 'meta_description', label: 'Meta Description' },
  { key: 'meta_keywords', label: 'Meta Keywords' },
  { key: 'summary', label: 'Summary' },
  { key: 'thumbnail_path', label: 'Thumbnail Path' },
];

function v3ListSchema({
  key,
  label,
  fields,
  labelKey,
}: {
  key: string;
  label: string;
  fields: OutputSchemaField[];
  labelKey: string;
}): OutputSchema {
  return {
    fields: [{ key, label, value: 'data', labelKey, listItems: fields }, paginationField],
  };
}

function v3CreatedListSchema({
  key,
  label,
  fields,
  labelKey,
}: {
  key: string;
  label: string;
  fields: OutputSchemaField[];
  labelKey: string;
}): OutputSchema {
  return {
    fields: [{ key, label, value: 'data', labelKey, listItems: fields }],
  };
}

function arraySchema({
  key,
  label,
  fields,
  itemLabel,
}: {
  key: string;
  label: string;
  fields: OutputSchemaField[];
  itemLabel: string;
}): OutputSchema {
  return {
    itemLabel,
    fields: [{ key, label, value: '', listItems: fields }],
  };
}

function findOrCreateSchema({
  label,
  fields,
  dataIsList,
  description,
  extra = [],
}: {
  label: string;
  fields: OutputSchemaField[];
  dataIsList: boolean;
  description?: string;
  extra?: OutputSchemaField[];
}): OutputSchema {
  return {
    fields: [
      { key: 'found', label: 'Found Existing', format: 'boolean' },
      dataIsList
        ? { key: 'data', label, description, listItems: fields }
        : { key: 'data', label, description },
      ...extra,
    ],
  };
}

const customerListOutputSchema: OutputSchema = {
  fields: [
    { key: 'customers', label: 'Customers', value: 'data', labelKey: 'email', listItems: customerFields },
    { ...paginationField, children: [...(paginationField.children ?? []), { key: 'cursor_pagination', label: 'Cursor Pagination' }] },
  ],
};
const createdCustomerListOutputSchema = v3CreatedListSchema({ key: 'customers', label: 'Customers', fields: customerFields, labelKey: 'email' });
const createdAddressListOutputSchema: OutputSchema = {
  fields: [
    { key: 'addresses', label: 'Addresses', value: 'data', labelKey: 'address1', listItems: addressFields },
    { key: 'already_existed', label: 'Already Existed', format: 'boolean' },
  ],
};
const addressListOutputSchema = v3ListSchema({ key: 'addresses', label: 'Addresses', fields: addressFields, labelKey: 'address1' });
const productListOutputSchema = v3ListSchema({ key: 'products', label: 'Products', fields: productFields, labelKey: 'name' });
const categoryListOutputSchema = v3ListSchema({ key: 'categories', label: 'Categories', fields: categoryFields, labelKey: 'name' });
const brandListOutputSchema = v3ListSchema({ key: 'brands', label: 'Brands', fields: brandFields, labelKey: 'name' });
const productOutputSchema: OutputSchema = {
  fields: [{ key: 'product', label: 'Product', value: 'data', children: productFields }, partialFailureField],
};
const getProductOutputSchema: OutputSchema = { fields: productFields };
const getCustomerOutputSchema: OutputSchema = { fields: customerFields };
const orderOutputSchema: OutputSchema = { fields: orderFields };
const orderListOutputSchema = arraySchema({ key: 'orders', label: 'Orders', fields: orderFields, itemLabel: 'Order {id}' });
const orderProductListOutputSchema = arraySchema({ key: 'line_items', label: 'Line Items', fields: orderProductFields, itemLabel: '{name}' });
const orderStatusListOutputSchema = arraySchema({ key: 'statuses', label: 'Order Statuses', fields: orderStatusFields, itemLabel: '{id} {name}' });
const blogPostOutputSchema: OutputSchema = { fields: [...blogPostFields, partialFailureField] };
const deleteProductOutputSchema: OutputSchema = {
  fields: [
    { key: 'deleted', label: 'Deleted', format: 'boolean' },
    { key: 'id', label: 'Product ID' },
  ],
};
const findOrCreateCustomerOutputSchema = findOrCreateSchema({ label: 'Customers', fields: customerFields, dataIsList: true });
const findOrCreateProductOutputSchema = findOrCreateSchema({
  extra: [partialFailureField],
  label: 'Product',
  fields: productFields,
  dataIsList: false,
  description: 'The created product. When products with the same SKU or name already exist, this is the list of matches instead (an object or a list, so the inner fields are shown as-is).',
});
const findOrCreateAddressOutputSchema = findOrCreateSchema({
  label: 'Address',
  fields: addressFields,
  dataIsList: false,
  description: 'The matching existing address. When a new address was created, this is a list holding the created address (an object or a list, so the inner fields are shown as-is).',
});

function webhookEventSchema({ idLabel, extra = [] }: { idLabel: string; extra?: OutputSchemaField[] }): OutputSchema {
  return {
    fields: [
      { key: 'scope', label: 'Event Scope' },
      { key: 'store_id', label: 'Store ID' },
      { key: 'producer', label: 'Producer' },
      { key: 'hash', label: 'Event Hash' },
      { key: 'created_at', label: 'Created At (Unix Seconds)', format: 'number' },
      {
        key: 'data',
        label: 'Data',
        children: [{ key: 'type', label: 'Resource Type' }, { key: 'id', label: idLabel }, ...extra],
      },
    ],
  };
}

const webhookEventOutputSchema = webhookEventSchema({ idLabel: 'Resource ID' });
const customerEventOutputSchema = webhookEventSchema({
  idLabel: 'Customer ID',
  extra: [
    { key: 'origin_channel_id', label: 'Origin Channel ID' },
    { key: 'channel_ids', label: 'Channel IDs' },
  ],
});
const orderStatusEventOutputSchema = webhookEventSchema({
  idLabel: 'Order ID',
  extra: [
    {
      key: 'status',
      label: 'Status',
      children: [
        { key: 'previous_status_id', label: 'Previous Status ID' },
        { key: 'new_status_id', label: 'New Status ID' },
      ],
    },
  ],
});
const shipmentEventOutputSchema = webhookEventSchema({
  idLabel: 'Shipment ID',
  extra: [{ key: 'orderId', label: 'Order ID' }],
});
const abandonedCartEventOutputSchema = webhookEventSchema({
  idLabel: 'Cart ID',
  extra: [{ key: 'token', label: 'Abandoned Cart Token' }],
});
const customerAddressEventOutputSchema = webhookEventSchema({
  idLabel: 'Address ID',
  extra: [{ key: 'address', label: 'Address', children: [{ key: 'customer_id', label: 'Customer ID' }] }],
});

export {
  abandonedCartEventOutputSchema,
  customerAddressEventOutputSchema,
  customerEventOutputSchema,
  orderStatusEventOutputSchema,
  shipmentEventOutputSchema,
  customerListOutputSchema,
  createdCustomerListOutputSchema,
  createdAddressListOutputSchema,
  addressListOutputSchema,
  productListOutputSchema,
  categoryListOutputSchema,
  brandListOutputSchema,
  productOutputSchema,
  getProductOutputSchema,
  getCustomerOutputSchema,
  orderOutputSchema,
  orderListOutputSchema,
  orderProductListOutputSchema,
  orderStatusListOutputSchema,
  blogPostOutputSchema,
  deleteProductOutputSchema,
  findOrCreateCustomerOutputSchema,
  findOrCreateProductOutputSchema,
  findOrCreateAddressOutputSchema,
  webhookEventOutputSchema,
};
