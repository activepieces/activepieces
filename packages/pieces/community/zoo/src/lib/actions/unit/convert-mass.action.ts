import { createAction, Property } from '@activepieces/pieces-framework';
import { zooAuth } from '../../auth'
import { unitConversion } from '../../common/unit-conversion';

export const convertMassAction = createAction({
  name: 'convert_mass',
  classification: 'READ',
  displayName: 'Convert Mass',
  description: 'Convert mass measurements between different units',
  audience: 'both',
  aiMetadata: { description: 'Convert a single mass/weight value between units such as kilograms, grams, and pounds. Use only for mass; other quantities have their own dedicated convert actions. Read-only calculation that returns the same result for the same inputs.', idempotent: true },
  auth: zooAuth,
  // category: 'Unit Conversion',
  propertyGroups: [{ key: 'conversion', display: 'section', label: 'Conversion', icon: 'sliders', props: ['value', 'inputUnit', 'outputUnit'] }],
  props: {
    value: Property.Number({
      displayName: 'Value',
      required: true,
      description: 'The mass value to convert',
    }),
    inputUnit: Property.StaticDropdown({
      displayName: 'Input Unit',
      required: true,
      width: 'half',
      options: {
        options: [
          { label: 'Kilograms', value: 'kg' },
          { label: 'Grams', value: 'g' },
          { label: 'Pounds', value: 'lb' },
        ],
      },
    }),
    outputUnit: Property.StaticDropdown({
      displayName: 'Output Unit',
      required: true,
      width: 'half',
      options: {
        options: [
          { label: 'Kilograms', value: 'kg' },
          { label: 'Grams', value: 'g' },
          { label: 'Pounds', value: 'lb' },
        ],
      },
    }),
  },
  async run({ auth, propsValue }) {
    return unitConversion.convert({
      token: auth.secret_text,
      quantity: 'mass',
      value: propsValue.value,
      inputUnit: propsValue.inputUnit,
      outputUnit: propsValue.outputUnit,
    });
  },
});
