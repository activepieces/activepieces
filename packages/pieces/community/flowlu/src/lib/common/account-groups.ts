import { PropertyGroup } from '@activepieces/pieces-framework';

export const flowluAccountGroups: PropertyGroup[] = [
  {
    key: 'owner_category',
    display: 'section',
    label: 'Owner and Category',
    icon: 'tag',
    props: ['owner_id', 'account_category_id', 'industry_id'],
  },
  {
    key: 'contact_details',
    display: 'section',
    label: 'Contact Details',
    icon: 'send',
    props: ['email', 'phone', 'web', 'telegram', 'skype'],
  },
  {
    key: 'social_profiles',
    display: 'section',
    label: 'Social Profiles',
    icon: 'users',
    props: ['link_facebook', 'link_linkedin', 'link_instagram'],
  },
  {
    key: 'billing_address',
    display: 'section',
    label: 'Billing Address',
    icon: 'location',
    props: [
      'billing_country',
      'billing_state',
      'billing_city',
      'billing_zip',
      'billing_address_line_1',
      'billing_address_line_2',
      'billing_address_line_3',
    ],
  },
  {
    key: 'shipping_address',
    display: 'section',
    label: 'Shipping Address',
    icon: 'location',
    props: [
      'shipping_country',
      'shipping_state',
      'shipping_city',
      'shipping_zip',
      'shipping_address_line_1',
      'shipping_address_line_2',
      'shipping_address_line_3',
    ],
  },
  {
    key: 'notes',
    display: 'section',
    label: 'Notes',
    icon: 'text',
    props: ['description', 'vat', 'bank_details'],
  },
];
