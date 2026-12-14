import { OutputSchema, OutputSchemaField } from '@activepieces/pieces-framework';

const addressFields: OutputSchemaField[] = [
  { key: 'first_name', label: 'First Name' },
  { key: 'last_name', label: 'Last Name' },
  { key: 'email', label: 'Email', format: 'email' },
  { key: 'company', label: 'Company' },
  { key: 'phone', label: 'Phone' },
  { key: 'line1', label: 'Line 1' },
  { key: 'line2', label: 'Line 2' },
  { key: 'line3', label: 'Line 3' },
  { key: 'city', label: 'City' },
  { key: 'state_code', label: 'State Code' },
  { key: 'state', label: 'State' },
  { key: 'zip', label: 'ZIP / Postal Code' },
  { key: 'country', label: 'Country' },
  { key: 'object', label: 'Object' },
  { key: 'validation_status', label: 'Validation Status' },
];

const customerFields: OutputSchemaField[] = [
  { key: 'id', label: 'Customer ID' },
  { key: 'first_name', label: 'First Name' },
  { key: 'last_name', label: 'Last Name' },
  { key: 'email', label: 'Email', format: 'email' },
  { key: 'company', label: 'Company' },
  { key: 'phone', label: 'Phone' },
  { key: 'auto_collection', label: 'Auto Collection' },
  { key: 'net_term_days', label: 'Net Term Days', format: 'number' },
  { key: 'taxability', label: 'Taxability' },
  { key: 'preferred_currency_code', label: 'Preferred Currency' },
  { key: 'card_status', label: 'Card Status' },
  { key: 'created_at', label: 'Created At (Unix Seconds)', format: 'number' },
  { key: 'updated_at', label: 'Updated At (Unix Seconds)', format: 'number' },
  { key: 'deleted', label: 'Deleted', format: 'boolean' },
  { key: 'billing_address', label: 'Billing Address', children: addressFields },
  { key: 'allow_direct_debit', label: 'Allow Direct Debit', format: 'boolean' },
  { key: 'locale', label: 'Locale' },
  { key: 'vat_number', label: 'VAT Number' },
  { key: 'invoice_notes', label: 'Invoice Notes' },
  { key: 'meta_data', label: 'Metadata' },
  { key: 'channel', label: 'Channel' },
  { key: 'excess_payments', label: 'Excess Payments (Minor Units)', format: 'number' },
  { key: 'promotional_credits', label: 'Promotional Credits (Minor Units)', format: 'number' },
  { key: 'refundable_credits', label: 'Refundable Credits (Minor Units)', format: 'number' },
  { key: 'unbilled_charges', label: 'Unbilled Charges (Minor Units)', format: 'number' },
  { key: 'pii_cleared', label: 'PII Cleared' },
  { key: 'resource_version', label: 'Resource Version', format: 'number' },
  { key: 'object', label: 'Object' },
  { key: 'mrr', label: 'MRR (Minor Units)', format: 'number' },
  { key: 'auto_close_invoices', label: 'Auto Close Invoices', format: 'boolean' },
  { key: 'primary_payment_source_id', label: 'Primary Payment Source ID' },
  { key: 'payment_method', label: 'Payment Method' },
  { key: 'balances', label: 'Balances' },
  { key: 'business_entity_id', label: 'Business Entity ID' },
  { key: 'consolidated_invoicing', label: 'Consolidated Invoicing' },
  { key: 'entity_identifier_standard', label: 'Entity Identifier Standard' },
  { key: 'fraud_flag', label: 'Fraud Flag' },
  { key: 'is_einvoice_enabled', label: 'Is Einvoice Enabled' },
  { key: 'offline_payment_method', label: 'Offline Payment Method' },
  { key: 'tax_providers_fields', label: 'Tax Providers Fields' },
  { key: 'vat_number_prefix', label: 'VAT Number Prefix' },
];

const subscriptionItemFields: OutputSchemaField[] = [
  { key: 'item_price_id', label: 'Item Price ID' },
  { key: 'item_type', label: 'Item Type' },
  { key: 'quantity', label: 'Quantity', format: 'number' },
  { key: 'unit_price', label: 'Unit Price (Minor Units)', format: 'number' },
  { key: 'amount', label: 'Amount (Minor Units)', format: 'number' },
  { key: 'free_quantity', label: 'Free Quantity', format: 'number' },
  { key: 'object', label: 'Object' },
  { key: 'billing_period', label: 'Billing Period', format: 'number' },
  { key: 'billing_period_unit', label: 'Billing Period Unit' },
  { key: 'billing_cycles', label: 'Billing Cycles', format: 'number' },
  { key: 'current_term_start', label: 'Current Term Start (Unix Seconds)', format: 'number' },
  { key: 'current_term_end', label: 'Current Term End (Unix Seconds)', format: 'number' },
  { key: 'next_billing_at', label: 'Next Billing At (Unix Seconds)', format: 'number' },
  { key: 'trial_end', label: 'Trial End (Unix Seconds)', format: 'number' },
  { key: 'contract_term_billing_cycle_on_renewal', label: 'Contract Term Billing Cycle On Renewal' },
  { key: 'quantity_in_decimal', label: 'Quantity In Decimal' },
  { key: 'unit_price_in_decimal', label: 'Unit Price In Decimal' },
];

const subscriptionFields: OutputSchemaField[] = [
  { key: 'id', label: 'Subscription ID' },
  { key: 'customer_id', label: 'Customer ID' },
  { key: 'status', label: 'Status' },
  { key: 'currency_code', label: 'Currency' },
  { key: 'billing_period', label: 'Billing Period', format: 'number' },
  { key: 'billing_period_unit', label: 'Billing Period Unit' },
  { key: 'current_term_start', label: 'Current Term Start (Unix Seconds)', format: 'number' },
  { key: 'current_term_end', label: 'Current Term End (Unix Seconds)', format: 'number' },
  { key: 'next_billing_at', label: 'Next Billing At (Unix Seconds)', format: 'number' },
  { key: 'created_at', label: 'Created At (Unix Seconds)', format: 'number' },
  { key: 'started_at', label: 'Started At (Unix Seconds)', format: 'number' },
  { key: 'activated_at', label: 'Activated At (Unix Seconds)', format: 'number' },
  { key: 'cancelled_at', label: 'Cancelled At (Unix Seconds)', format: 'number' },
  { key: 'mrr', label: 'MRR (Minor Units)', format: 'number' },
  { key: 'due_invoices_count', label: 'Due Invoices', format: 'number' },
  { key: 'due_since', label: 'Due Since (Unix Seconds)', format: 'number' },
  { key: 'total_dues', label: 'Total Dues (Minor Units)', format: 'number' },
  {
    key: 'subscription_items',
    label: 'Subscription Items',
    labelKey: 'item_price_id',
    listItems: subscriptionItemFields,
  },
  { key: 'base_currency_code', label: 'Base Currency' },
  { key: 'auto_collection', label: 'Auto Collection' },
  { key: 'billing_cycles', label: 'Billing Cycles', format: 'number' },
  { key: 'start_date', label: 'Start Date (Unix Seconds)', format: 'number' },
  { key: 'trial_end', label: 'Trial End (Unix Seconds)', format: 'number' },
  { key: 'cancel_at', label: 'Cancel At (Unix Seconds)', format: 'number' },
  { key: 'cancel_reason', label: 'Cancel Reason' },
  { key: 'cancel_reason_code', label: 'Cancel Reason Code' },
  { key: 'pause_date', label: 'Pause Date (Unix Seconds)', format: 'number' },
  { key: 'resume_date', label: 'Resume Date (Unix Seconds)', format: 'number' },
  { key: 'skip_billing_cycles', label: 'Skip Billing Cycles', format: 'number' },
  { key: 'net_term_days', label: 'Net Term Days', format: 'number' },
  { key: 'payment_source_id', label: 'Payment Source ID' },
  { key: 'po_number', label: 'PO Number' },
  { key: 'invoice_notes', label: 'Invoice Notes' },
  { key: 'meta_data', label: 'Metadata' },
  { key: 'coupons', label: 'Coupons' },
  { key: 'has_scheduled_changes', label: 'Has Scheduled Changes', format: 'boolean' },
  { key: 'decommissioned', label: 'Decommissioned', format: 'boolean' },
  { key: 'deleted', label: 'Deleted', format: 'boolean' },
  { key: 'channel', label: 'Channel' },
  { key: 'updated_at', label: 'Updated At (Unix Seconds)', format: 'number' },
  { key: 'resource_version', label: 'Resource Version', format: 'number' },
  { key: 'object', label: 'Object' },
  { key: 'trial_start', label: 'Trial Start (Unix Seconds)', format: 'number' },
  { key: 'remaining_billing_cycles', label: 'Remaining Billing Cycles', format: 'number' },
  { key: 'exchange_rate', label: 'Exchange Rate', format: 'number' },
  { key: 'auto_close_invoices', label: 'Auto Close Invoices', format: 'boolean' },
  { key: 'has_scheduled_advance_invoices', label: 'Has Scheduled Advance Invoices', format: 'boolean' },
  { key: 'cancel_schedule_created_at', label: 'Cancel Scheduled At (Unix Seconds)', format: 'number' },
  { key: 'charged_items', label: 'Charged Items' },
  { key: 'billing_override', label: 'Billing Override' },
  { key: 'business_entity_id', label: 'Business Entity ID' },
  { key: 'contract_term', label: 'Contract Term' },
  { key: 'contract_term_billing_cycle_on_renewal', label: 'Contract Term Billing Cycle On Renewal' },
  { key: 'create_pending_invoices', label: 'Create Pending Invoices' },
  { key: 'discounts', label: 'Discounts' },
  { key: 'free_period', label: 'Free Period' },
  { key: 'free_period_unit', label: 'Free Period Unit' },
  { key: 'item_tiers', label: 'Item Tiers' },
  { key: 'shipping_address', label: 'Shipping Address', children: addressFields },
  { key: 'trial_end_action', label: 'Trial End Action' },
];

const lineItemFields: OutputSchemaField[] = [
  { key: 'id', label: 'Line Item ID' },
  { key: 'description', label: 'Description' },
  { key: 'entity_type', label: 'Entity Type' },
  { key: 'entity_id', label: 'Entity ID' },
  { key: 'quantity', label: 'Quantity', format: 'number' },
  { key: 'unit_amount', label: 'Unit Amount (Minor Units)', format: 'number' },
  { key: 'amount', label: 'Amount (Minor Units)', format: 'number' },
  { key: 'customer_id', label: 'Customer ID' },
  { key: 'subscription_id', label: 'Subscription ID' },
  { key: 'date_from', label: 'Date From (Unix Seconds)', format: 'number' },
  { key: 'date_to', label: 'Date To (Unix Seconds)', format: 'number' },
  { key: 'pricing_model', label: 'Pricing Model' },
  { key: 'is_taxed', label: 'Is Taxed', format: 'boolean' },
  { key: 'tax_amount', label: 'Tax Amount (Minor Units)', format: 'number' },
  { key: 'discount_amount', label: 'Discount Amount (Minor Units)', format: 'number' },
  { key: 'item_level_discount_amount', label: 'Item Level Discount (Minor Units)', format: 'number' },
  { key: 'object', label: 'Object' },
  { key: 'metered', label: 'Metered', format: 'boolean' },
  { key: 'tax_exempt_reason', label: 'Tax Exempt Reason' },
  { key: 'quantity_in_decimal', label: 'Quantity In Decimal' },
  { key: 'proration_mode', label: 'Proration Mode' },
];

const invoiceFields: OutputSchemaField[] = [
  { key: 'id', label: 'Invoice ID' },
  { key: 'customer_id', label: 'Customer ID' },
  { key: 'subscription_id', label: 'Subscription ID' },
  { key: 'status', label: 'Status' },
  { key: 'currency_code', label: 'Currency' },
  { key: 'total', label: 'Total (Minor Units)', format: 'number' },
  { key: 'amount_paid', label: 'Amount Paid (Minor Units)', format: 'number' },
  { key: 'amount_due', label: 'Amount Due (Minor Units)', format: 'number' },
  { key: 'date', label: 'Date (Unix Seconds)', format: 'number' },
  { key: 'due_date', label: 'Due Date (Unix Seconds)', format: 'number' },
  { key: 'paid_at', label: 'Paid At (Unix Seconds)', format: 'number' },
  { key: 'line_items', label: 'Line Items', labelKey: 'description', listItems: lineItemFields },
  { key: 'sub_total', label: 'Subtotal (Minor Units)', format: 'number' },
  { key: 'tax', label: 'Tax (Minor Units)', format: 'number' },
  { key: 'amount_adjusted', label: 'Amount Adjusted (Minor Units)', format: 'number' },
  { key: 'credits_applied', label: 'Credits Applied (Minor Units)', format: 'number' },
  { key: 'write_off_amount', label: 'Write-off Amount (Minor Units)', format: 'number' },
  { key: 'base_currency_code', label: 'Base Currency' },
  { key: 'exchange_rate', label: 'Exchange Rate', format: 'number' },
  { key: 'price_type', label: 'Price Type' },
  { key: 'recurring', label: 'Recurring', format: 'boolean' },
  { key: 'first_invoice', label: 'First Invoice', format: 'boolean' },
  { key: 'has_advance_charges', label: 'Has Advance Charges', format: 'boolean' },
  { key: 'is_gifted', label: 'Is Gifted', format: 'boolean' },
  { key: 'term_finalized', label: 'Term Finalized', format: 'boolean' },
  { key: 'net_term_days', label: 'Net Term Days', format: 'number' },
  { key: 'generated_at', label: 'Generated At (Unix Seconds)', format: 'number' },
  { key: 'updated_at', label: 'Updated At (Unix Seconds)', format: 'number' },
  { key: 'channel', label: 'Channel' },
  { key: 'deleted', label: 'Deleted', format: 'boolean' },
  { key: 'resource_version', label: 'Resource Version', format: 'number' },
  { key: 'object', label: 'Object' },
  { key: 'amount_to_collect', label: 'Amount to Collect (Minor Units)', format: 'number' },
  { key: 'new_sales_amount', label: 'New Sales Amount (Minor Units)', format: 'number' },
  { key: 'round_off_amount', label: 'Round-off Amount (Minor Units)', format: 'number' },
  { key: 'dunning_attempts', label: 'Dunning Attempts' },
  { key: 'applied_credits', label: 'Applied Credits' },
  { key: 'adjustment_credit_notes', label: 'Adjustment Credit Notes' },
  { key: 'issued_credit_notes', label: 'Issued Credit Notes' },
  { key: 'line_item_discounts', label: 'Line Item Discounts' },
  { key: 'line_item_taxes', label: 'Line Item Taxes' },
  { key: 'linked_payments', label: 'Linked Payments' },
  { key: 'linked_orders', label: 'Linked Orders' },
  { key: 'reference_transactions', label: 'Reference Transactions' },
  { key: 'billing_address', label: 'Billing Address', children: addressFields },
  { key: 'import_status', label: 'Import Status' },
  { key: 'site_details_at_creation', label: 'Site Details at Creation' },
  { key: 'business_entity_id', label: 'Business Entity ID' },
  { key: 'discounts', label: 'Discounts' },
  { key: 'line_items_next_offset', label: 'Line Items Next Offset' },
  { key: 'notes', label: 'Notes' },
  { key: 'po_number', label: 'PO Number' },
  { key: 'shipping_address', label: 'Shipping Address', children: addressFields },
  { key: 'statement_descriptor', label: 'Statement Descriptor' },
  { key: 'taxes', label: 'Taxes' },
  { key: 'vat_number', label: 'VAT Number' },
  { key: 'vat_number_prefix', label: 'VAT Number Prefix' },
];

const itemPriceFields: OutputSchemaField[] = [
  { key: 'id', label: 'Item Price ID' },
  { key: 'name', label: 'Name' },
  { key: 'external_name', label: 'External Name' },
  { key: 'item_id', label: 'Item ID' },
  { key: 'item_type', label: 'Item Type' },
  { key: 'status', label: 'Status' },
  { key: 'pricing_model', label: 'Pricing Model' },
  { key: 'price', label: 'Price (Minor Units)', format: 'number' },
  { key: 'currency_code', label: 'Currency' },
  { key: 'period', label: 'Period', format: 'number' },
  { key: 'period_unit', label: 'Period Unit' },
  { key: 'created_at', label: 'Created At (Unix Seconds)', format: 'number' },
  { key: 'description', label: 'Description' },
  { key: 'item_family_id', label: 'Item Family ID' },
  { key: 'free_quantity', label: 'Free Quantity', format: 'number' },
  { key: 'is_taxable', label: 'Is Taxable', format: 'boolean' },
  { key: 'updated_at', label: 'Updated At (Unix Seconds)', format: 'number' },
  { key: 'resource_version', label: 'Resource Version', format: 'number' },
  { key: 'object', label: 'Object' },
  { key: 'channel', label: 'Channel' },
  { key: 'deleted', label: 'Deleted', format: 'boolean' },
  { key: 'show_description_in_invoices', label: 'Show Description in Invoices', format: 'boolean' },
  { key: 'show_description_in_quotes', label: 'Show Description in Quotes', format: 'boolean' },
  { key: 'billing_cycles', label: 'Billing Cycles' },
  { key: 'business_entity_id', label: 'Business Entity ID' },
  { key: 'invoice_notes', label: 'Invoice Notes' },
  { key: 'tax_providers_fields', label: 'Tax Providers Fields' },
  { key: 'trial_end_action', label: 'Trial End Action' },
];

const transactionFields: OutputSchemaField[] = [
  { key: 'id', label: 'Transaction ID' },
  { key: 'customer_id', label: 'Customer ID' },
  { key: 'subscription_id', label: 'Subscription ID' },
  { key: 'type', label: 'Type' },
  { key: 'status', label: 'Status' },
  { key: 'amount', label: 'Amount (Minor Units)', format: 'number' },
  { key: 'currency_code', label: 'Currency' },
  { key: 'payment_method', label: 'Payment Method' },
  { key: 'gateway', label: 'Gateway' },
  { key: 'date', label: 'Date (Unix Seconds)', format: 'number' },
  { key: 'error_text', label: 'Error Text' },
  { key: 'base_currency_code', label: 'Base Currency' },
  { key: 'exchange_rate', label: 'Exchange Rate', format: 'number' },
  { key: 'settled_at', label: 'Settled At (Unix Seconds)', format: 'number' },
  { key: 'linked_invoices', label: 'Linked Invoices' },
  { key: 'updated_at', label: 'Updated At (Unix Seconds)', format: 'number' },
  { key: 'deleted', label: 'Deleted', format: 'boolean' },
  { key: 'resource_version', label: 'Resource Version', format: 'number' },
  { key: 'object', label: 'Object' },
  { key: 'linked_refunds', label: 'Linked Refunds' },
  { key: 'amount_unused', label: 'Amount Unused (Minor Units)', format: 'number' },
  { key: 'business_entity_id', label: 'Business Entity ID' },
  { key: 'error_code', label: 'Error Code' },
  { key: 'fraud_flag', label: 'Fraud Flag' },
  { key: 'gateway_account_id', label: 'Gateway Account ID' },
  { key: 'id_at_gateway', label: 'Gateway Transaction ID' },
  { key: 'linked_payments', label: 'Linked Payments' },
  { key: 'payment_source_id', label: 'Payment Source ID' },
  { key: 'reference_number', label: 'Reference Number' },
];

const creditNoteFields: OutputSchemaField[] = [
  { key: 'id', label: 'Credit Note ID' },
  { key: 'status', label: 'Status' },
  { key: 'total', label: 'Total (Minor Units)', format: 'number' },
  { key: 'type', label: 'Type' },
  { key: 'reason_code', label: 'Reason Code' },
  { key: 'customer_id', label: 'Customer ID' },
  { key: 'subscription_id', label: 'Subscription ID' },
  { key: 'reference_invoice_id', label: 'Reference Invoice ID' },
  { key: 'currency_code', label: 'Currency' },
  { key: 'price_type', label: 'Price Type' },
  { key: 'date', label: 'Date (Unix Seconds)', format: 'number' },
  { key: 'sub_total', label: 'Subtotal (Minor Units)', format: 'number' },
  { key: 'amount_allocated', label: 'Amount Allocated (Minor Units)', format: 'number' },
  { key: 'amount_refunded', label: 'Amount Refunded (Minor Units)', format: 'number' },
  { key: 'amount_available', label: 'Amount Available (Minor Units)', format: 'number' },
  { key: 'updated_at', label: 'Updated At (Unix Seconds)', format: 'number' },
  { key: 'deleted', label: 'Deleted', format: 'boolean' },
  { key: 'resource_version', label: 'Resource Version', format: 'number' },
  { key: 'object', label: 'Object' },
  { key: 'base_currency_code', label: 'Base Currency Code' },
  { key: 'billing_address', label: 'Billing Address', children: addressFields },
  { key: 'business_entity_id', label: 'Business Entity ID' },
  { key: 'channel', label: 'Channel' },
  { key: 'discounts', label: 'Discounts' },
  { key: 'exchange_rate', label: 'Exchange Rate', format: 'number' },
  { key: 'generated_at', label: 'Generated At (Unix Seconds)', format: 'number' },
  { key: 'line_items', label: 'Line Items' },
  { key: 'linked_refunds', label: 'Linked Refunds' },
  { key: 'round_off_amount', label: 'Round-off Amount (Minor Units)', format: 'number' },
  { key: 'shipping_address', label: 'Shipping Address', children: addressFields },
  { key: 'site_details_at_creation', label: 'Site Details At Creation' },
  { key: 'taxes', label: 'Taxes' },
  { key: 'vat_number', label: 'VAT Number' },
  { key: 'allocations', label: 'Allocations' },
  { key: 'create_reason_code', label: 'Create Reason Code' },
  { key: 'customer_notes', label: 'Customer Notes' },
  { key: 'notes', label: 'Notes' },
  { key: 'fractional_correction', label: 'Fractional Correction (Minor Units)', format: 'number' },
  { key: 'line_item_discounts', label: 'Line Item Discounts' },
  { key: 'line_item_taxes', label: 'Line Item Taxes' },
  { key: 'refunded_at', label: 'Refunded At (Unix Seconds)', format: 'number' },
];

const nextOffsetField: OutputSchemaField = {
  key: 'next_offset',
  label: 'Next Offset',
  description: 'Pass as Offset to fetch the next page. Null when there are no more results.',
};

function eventSchema(contentFields: OutputSchemaField[]): OutputSchema {
  return {
    fields: [
      { key: 'id', label: 'Event ID' },
      { key: 'event_type', label: 'Event Type' },
      { key: 'occurred_at', label: 'Occurred At (Unix Seconds)', format: 'number' },
      { key: 'source', label: 'Source' },
      { key: 'api_version', label: 'API Version' },
      { key: 'content', label: 'Content', children: contentFields },
    ],
  };
}

const customerContent: OutputSchemaField = { key: 'customer', label: 'Customer', children: customerFields };
const subscriptionContent: OutputSchemaField = { key: 'subscription', label: 'Subscription', children: subscriptionFields };
const invoiceContent: OutputSchemaField = { key: 'invoice', label: 'Invoice', children: invoiceFields };
const transactionContent: OutputSchemaField = { key: 'transaction', label: 'Transaction', children: transactionFields };
const cardField: OutputSchemaField = { key: 'card', label: 'Card' };
const unbilledChargesField: OutputSchemaField = { key: 'unbilled_charges', label: 'Unbilled Charges' };

export const customerEnvelopeSchema: OutputSchema = { fields: [customerContent, cardField] };

export const subscriptionEnvelopeSchema: OutputSchema = {
  fields: [subscriptionContent, customerContent, cardField, invoiceContent, unbilledChargesField],
};

export const getSubscriptionSchema: OutputSchema = {
  fields: [subscriptionContent, customerContent, cardField],
};

export const subscriptionChangeSchema: OutputSchema = {
  fields: [
    subscriptionContent,
    customerContent,
    cardField,
    invoiceContent,
    unbilledChargesField,
    { key: 'credit_notes', label: 'Credit Notes', labelKey: 'id', listItems: creditNoteFields },
  ],
};

export const transactionEnvelopeSchema: OutputSchema = { fields: [transactionContent] };

export const listTransactionsSchema: OutputSchema = {
  fields: [
    { key: 'items', label: 'Transactions', labelKey: 'id', listItems: transactionFields },
    nextOffsetField,
  ],
};

export const invoiceEnvelopeSchema: OutputSchema = { fields: [invoiceContent] };

export const listCustomersSchema: OutputSchema = {
  fields: [
    { key: 'items', label: 'Customers', labelKey: 'email', listItems: customerFields },
    nextOffsetField,
  ],
};

export const listSubscriptionsSchema: OutputSchema = {
  fields: [
    {
      key: 'items',
      label: 'Subscriptions',
      listItems: [subscriptionContent, customerContent],
    },
    nextOffsetField,
  ],
};

export const listItemPricesSchema: OutputSchema = {
  fields: [
    { key: 'items', label: 'Item Prices', labelKey: 'name', listItems: itemPriceFields },
    nextOffsetField,
  ],
};

export const listInvoicesSchema: OutputSchema = {
  fields: [
    { key: 'items', label: 'Invoices', labelKey: 'id', listItems: invoiceFields },
    nextOffsetField,
  ],
};

export const customerEventSchema: OutputSchema = eventSchema([customerContent]);

export const subscriptionEventSchema: OutputSchema = eventSchema([
  subscriptionContent,
  customerContent,
  invoiceContent,
]);

export const invoiceEventSchema: OutputSchema = eventSchema([invoiceContent]);

export const paymentEventSchema: OutputSchema = eventSchema([
  transactionContent,
  invoiceContent,
  customerContent,
  subscriptionContent,
]);
