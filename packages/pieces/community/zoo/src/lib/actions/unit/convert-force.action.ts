import { createAction, Property } from '@activepieces/pieces-framework';
import { zooAuth } from '../../auth'
import { unitConversion } from '../../common/unit-conversion';

export const convertForceAction = createAction({
  name: 'convert_force',
  classification: 'READ',
  displayName: 'Convert Force',
  description: 'Convert force measurements between different units',
  audience: 'both',
  aiMetadata: { description: 'Convert a single force value between newtons, pound-force, dynes, kiloponds, millinewtons, micronewtons, and poundals. Use only for force; other quantities have their own dedicated convert actions. Read-only calculation that returns the same result for the same inputs.', idempotent: true },
  auth: zooAuth,
  // category: 'Unit Conversion',
  propertyGroups: [{ key: 'conversion', display: 'section', label: 'Conversion', icon: 'sliders', props: ['value', 'inputUnit', 'outputUnit'] }],
  props: {
    value: Property.Number({
      displayName: 'Value',
      required: true,
      description: 'The force value to convert',
    }),
    inputUnit: Property.StaticDropdown({
      displayName: 'Input Unit',
      required: true,
      width: 'half',
      options: {
        options: [
          { label: 'Newtons', value: 'N' },
          { label: 'Pound-force', value: 'lbf' },
          { label: 'Dynes', value: 'dyn' },
          { label: 'Kiloponds', value: 'kiloponds' },
          { label: 'Millinewtons', value: 'millinewtons' },
          { label: 'Micronewtons', value: 'micronewtons' },
          { label: 'Poundals', value: 'poundals' },
        ],
      },
    }),
    outputUnit: Property.StaticDropdown({
      displayName: 'Output Unit',
      required: true,
      width: 'half',
      options: {
        options: [
          { label: 'Newtons', value: 'N' },
          { label: 'Pound-force', value: 'lbf' },
          { label: 'Dynes', value: 'dyn' },
          { label: 'Kiloponds', value: 'kiloponds' },
          { label: 'Millinewtons', value: 'millinewtons' },
          { label: 'Micronewtons', value: 'micronewtons' },
          { label: 'Poundals', value: 'poundals' },
        ],
      },
    }),
  },
  async run({ auth, propsValue }) {
    return unitConversion.convert({
      token: auth.secret_text,
      quantity: 'force',
      value: propsValue.value,
      inputUnit: propsValue.inputUnit,
      outputUnit: propsValue.outputUnit,
    });
  },
});
