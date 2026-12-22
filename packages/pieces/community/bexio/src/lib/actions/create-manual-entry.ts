import { createAction, MarkdownVariant, Property, DynamicPropsValue, InputPropertyMap } from '@activepieces/pieces-framework';
import { bexioAuth } from '../auth';
import { BexioClient } from '../common/client';
import { BexioManualEntry, BexioManualEntryResponse } from '../common/types';
import { bexioAi } from '../common/ai-helpers';
import { bexioOutputSchemas } from '../common/output-schemas';

export const createManualEntryAction = createAction({
  auth: bexioAuth,
  name: 'create_manual_entry',
  classification: 'WRITE',
  displayName: 'Create Manual Entry',
  description: 'Create a manual accounting entry (single, compound, or group)',
  audience: 'human',
  outputSchema: bexioOutputSchemas.manualEntryOutputSchema,
  aiMetadata: { description: 'Books a manual accounting entry in Bexio in one of three modes: a single debit/credit line, a compound entry distributing a total across several accounts, or a group of multiple complete bookings sharing one reference. Use to post journal entries directly to the ledger; requires a booking date and the entry lines for the chosen mode (account ids resolvable via Find Account). Not idempotent: each call posts new ledger bookings.', idempotent: false },
  props: {
    type: Property.StaticDropdown({
      displayName: 'Entry Type',
      required: true,
      defaultValue: 'manual_single_entry',
      display: 'cards',
      options: {
        disabled: false,
        options: [
          {
            label: 'Single',
            value: 'manual_single_entry',
            description: 'Debit + credit',
            icon: 'text',
          },
          {
            label: 'Compound',
            value: 'manual_compound_entry',
            description: 'Split a total',
            icon: 'sliders',
          },
          {
            label: 'Group',
            value: 'manual_group_entry',
            description: 'Many bookings',
            icon: 'file',
          },
        ],
      },
    }),
    date: Property.ShortText({
      displayName: 'Booking Date',
      placeholder: 'YYYY-MM-DD',
      required: true,
      width: 'half',
    }),
    reference_nr: Property.ShortText({
      displayName: 'Reference Number',
      required: false,
      width: 'half',
    }),
    entryFields: Property.DynamicProperties({
      auth: bexioAuth,
      displayName: 'Entry Details',
      required: true,
      refreshers: ['type', 'auth'],
      props: async ({ type, auth }): Promise<InputPropertyMap> => {
        const entryType = (type as unknown as string) || 'manual_single_entry';
        
        let accounts: Array<{ id: number; account_no: string; name: string }> = [];
        let taxes: Array<{ id: number; name: string; percentage: string }> = [];
        let currencies: Array<{ id: number; name: string }> = [];

        if (auth) {
          try {
            const client = new BexioClient(auth);
            const accountPage = await bexioAi.listAll<{ id: number; account_no: string; name: string }>({ auth, path: '/2.0/accounts' });
            accounts = accountPage.truncated ? [] : accountPage.items;
            taxes = await client.get<Array<{ id: number; name: string; percentage: string }>>('/taxes');
            currencies = await client.get<Array<{ id: number; name: string }>>('/3.0/currencies');
          } catch (error) {
            console.warn('Failed to fetch accounts/taxes/currencies:', error);
          }
        }

        const accountOptions = accounts.map((acc) => ({
          label: `${acc.account_no} - ${acc.name}`,
          value: acc.id,
        }));

        const taxOptions = taxes.map((tax) => ({
          label: `${tax.name} (${tax.percentage}%)`,
          value: tax.id,
        }));

        const currencyOptions = currencies.map((curr) => ({
          label: curr.name,
          value: curr.id,
        }));

        if (entryType === 'manual_single_entry') {
          return {
            debit_account: accountOptions.length > 0
              ? Property.StaticDropdown({
                  displayName: 'Debit Account',
                  description: 'Account to debit.',
                  required: true,
                  options: {
                    disabled: false,
                    options: accountOptions,
                  },
                })
              : Property.Number({
                  displayName: 'Debit Account ID',
                  description: 'Account ID to debit.',
                  required: true,
                }),
            credit_account: accountOptions.length > 0
              ? Property.StaticDropdown({
                  displayName: 'Credit Account',
                  description: 'Account to credit.',
                  required: true,
                  options: {
                    disabled: false,
                    options: accountOptions,
                  },
                })
              : Property.Number({
                  displayName: 'Credit Account ID',
                  description: 'Account ID to credit.',
                  required: true,
                }),
            amount: Property.Number({
              displayName: 'Amount',
              required: true,
            }),
            description: Property.ShortText({
              displayName: 'Description',
              required: false,
            }),
            tax_id: taxOptions.length > 0
              ? Property.StaticDropdown({
                  displayName: 'Tax',
                  required: false,
                  options: {
                    disabled: false,
                    options: taxOptions,
                  },
                })
              : Property.Number({
                  displayName: 'Tax ID',
                  required: false,
                }),
            tax_account: accountOptions.length > 0
              ? Property.StaticDropdown({
                  displayName: 'Tax Account',
                  description: 'Account for tax calculation',
                  required: false,
                  options: {
                    disabled: false,
                    options: accountOptions,
                  },
                })
              : Property.Number({
                  displayName: 'Tax Account ID',
                  description: 'Account ID for tax calculation',
                  required: false,
                }),
            currency_id: currencyOptions.length > 0
              ? Property.StaticDropdown({
                  displayName: 'Currency',
                  required: false,
                  options: {
                    disabled: false,
                    options: currencyOptions,
                  },
                })
              : Property.Number({
                  displayName: 'Currency ID',
                  required: false,
                }),
            currency_factor: Property.Number({
              displayName: 'Currency Factor',
              description: 'Exchange rate factor (defaults to 1)',
              required: false,
            }),
          };
        } else {
          const isCompound = entryType === 'manual_compound_entry';
          
          return {
            helper_info: Property.MarkDown({
              value: isCompound
                ? 'Each line books to one account: set either a debit or a credit account.'
                : 'Each line is a full booking with a debit and a credit account.',
              variant: MarkdownVariant.TIP,
            }),
            entries: Property.Array({
              displayName: 'Entries',
              description: isCompound
                ? 'Lines that together distribute the total.'
                : 'Complete bookings sharing one reference.',
              required: true,
              properties: {
                debit_account_id: accountOptions.length > 0
                  ? Property.StaticDropdown({
                      displayName: 'Debit Account',
                      description: isCompound
                        ? 'Leave empty if this line is a credit.'
                        : 'Account to debit.',
                      required: !isCompound,
                      options: {
                        disabled: false,
                        options: accountOptions,
                      },
                    })
                  : Property.Number({
                      displayName: 'Debit Account ID',
                      description: isCompound
                        ? 'Leave 0 if this line is a credit.'
                        : 'Account ID to debit.',
                      required: !isCompound,
                    }),
                credit_account_id: accountOptions.length > 0
                  ? Property.StaticDropdown({
                      displayName: 'Credit Account',
                      description: isCompound
                        ? 'Leave empty if this line is a debit.'
                        : 'Account to credit.',
                      required: !isCompound,
                      options: {
                        disabled: false,
                        options: accountOptions,
                      },
                    })
                  : Property.Number({
                      displayName: 'Credit Account ID',
                      description: isCompound
                        ? 'Leave 0 if this line is a debit.'
                        : 'Account ID to credit.',
                      required: !isCompound,
                    }),
                amount: Property.Number({
                  displayName: 'Amount',
                  required: true,
                }),
                description: Property.ShortText({
                  displayName: 'Description',
                  description: 'Text for this line.',
                  required: false,
                }),
                tax_id: taxOptions.length > 0
                  ? Property.StaticDropdown({
                      displayName: 'Tax',
                      required: false,
                      options: {
                        disabled: false,
                        options: taxOptions,
                      },
                    })
                  : Property.Number({
                      displayName: 'Tax ID',
                      required: false,
                    }),
                tax_account_id: accountOptions.length > 0
                  ? Property.StaticDropdown({
                      displayName: 'Tax Account',
                      description: 'Account for tax calculation.',
                      required: false,
                      options: {
                        disabled: false,
                        options: accountOptions,
                      },
                    })
                  : Property.Number({
                      displayName: 'Tax Account ID',
                      description: 'Account ID for tax calculation.',
                      required: false,
                    }),
                currency_id: currencyOptions.length > 0
                  ? Property.StaticDropdown({
                      displayName: 'Currency',
                      required: false,
                      options: {
                        disabled: false,
                        options: currencyOptions,
                      },
                    })
                  : Property.Number({
                      displayName: 'Currency ID',
                      required: false,
                    }),
                currency_factor: Property.Number({
                  displayName: 'Currency Factor',
                  description: 'Exchange rate factor (defaults to 1)',
                  required: false,
                }),
              },
            }),
          };
        }
      },
    }),
  },
  propertyGroups: [
    { key: 'entry', display: 'section', label: 'Entry', icon: 'file', props: ['type', 'date', 'reference_nr', 'entryFields'] },
  ],
  async run(context) {
    const client = new BexioClient(context.auth);
    const entryType = context.propsValue.type as 'manual_single_entry' | 'manual_compound_entry' | 'manual_group_entry';
    const entryFields = context.propsValue.entryFields as DynamicPropsValue;
    
    let entries: BexioManualEntry[] = [];

    if (entryType === 'manual_single_entry') {
      const entry: BexioManualEntry = {
        debit_account_id: entryFields['debit_account'] as number,
        credit_account_id: entryFields['credit_account'] as number,
        amount: entryFields['amount'] as number,
      };

      if (entryFields['description']) {
        entry.description = entryFields['description'] as string;
      }
      if (entryFields['tax_id']) {
        entry.tax_id = entryFields['tax_id'] as number;
      }
      if (entryFields['tax_account']) {
        entry.tax_account_id = entryFields['tax_account'] as number;
      }
      if (entryFields['currency_id']) {
        entry.currency_id = entryFields['currency_id'] as number;
      }
      if (entryFields['currency_factor']) {
        entry.currency_factor = entryFields['currency_factor'] as number;
      }

      entries = [entry];
    } else {
      const entriesArray = entryFields['entries'] as Array<Record<string, unknown>> | undefined;
      
      if (!entriesArray || entriesArray.length === 0) {
        throw new Error('At least one entry is required for compound or group entries');
      }
      
      entries = entriesArray.map((entry) => {
        const bexioEntry: BexioManualEntry = {
          amount: entry['amount'] as number,
        };

        const debitAccountId = entry['debit_account_id'] as number | undefined;
        if (debitAccountId && debitAccountId !== 0) {
          bexioEntry.debit_account_id = debitAccountId;
        }

        const creditAccountId = entry['credit_account_id'] as number | undefined;
        if (creditAccountId && creditAccountId !== 0) {
          bexioEntry.credit_account_id = creditAccountId;
        }

        if (entry['description']) {
          bexioEntry.description = entry['description'] as string;
        }
        
        const taxId = entry['tax_id'] as number | undefined;
        if (taxId && taxId !== 0) {
          bexioEntry.tax_id = taxId;
        }
        
        const taxAccountId = entry['tax_account_id'] as number | undefined;
        if (taxAccountId && taxAccountId !== 0) {
          bexioEntry.tax_account_id = taxAccountId;
        }
        
        const currencyId = entry['currency_id'] as number | undefined;
        if (currencyId && currencyId !== 0) {
          bexioEntry.currency_id = currencyId;
        }
        
        if (entry['currency_factor']) {
          bexioEntry.currency_factor = entry['currency_factor'] as number;
        }

        return bexioEntry;
      });
    }

    const requestBody = {
      type: entryType,
      date: context.propsValue.date,
      reference_nr: context.propsValue.reference_nr,
      entries,
    };

    const response = await client.post<BexioManualEntryResponse>(
      '/3.0/accounting/manual_entries',
      requestBody
    );

    return response;
  },
});

