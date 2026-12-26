import { createAction, Property } from '@activepieces/pieces-framework';
import { zooAuth } from '../../auth'
import { unitConversion } from '../../common/unit-conversion';

export const convertPressureAction = createAction({
  name: 'convert_pressure',
  classification: 'READ',
  displayName: 'Convert Pressure',
  description: 'Convert pressure measurements between different units',
  audience: 'both',
  aiMetadata: { description: 'Convert a single pressure value between pascal, kilopascal, bar, atmosphere, psi, hectopascals, and millibars. Use only for pressure; other quantities have their own dedicated convert actions. Read-only calculation that returns the same result for the same inputs.', idempotent: true },
  auth: zooAuth,
  // category: 'Unit Conversion',
  propertyGroups: [{ key: 'conversion', display: 'section', label: 'Conversion', icon: 'sliders', props: ['value', 'inputUnit', 'outputUnit'] }],
  props: {
    value: Property.Number({
      displayName: 'Value',
      required: true,
      description: 'The pressure value to convert',
    }),
    inputUnit: Property.StaticDropdown({
      displayName: 'Input Unit',
      required: true,
      width: 'half',
      options: {
        options: [
          { label: 'Pascal', value: 'Pa' },
          { label: 'Kilopascal', value: 'kPa' },
          { label: 'Bar', value: 'bar' },
          { label: 'Atmosphere', value: 'atm' },
          { label: 'Pounds per Square Inch', value: 'psi' },
          { label: 'Hectopascals', value: 'hectopascals' },
          { label: 'Millibars', value: 'millibars' },
        ],
      },
    }),
    outputUnit: Property.StaticDropdown({
      displayName: 'Output Unit',
      required: true,
      width: 'half',
      options: {
        options: [
          { label: 'Pascal', value: 'Pa' },
          { label: 'Kilopascal', value: 'kPa' },
          { label: 'Bar', value: 'bar' },
          { label: 'Atmosphere', value: 'atm' },
          { label: 'Pounds per Square Inch', value: 'psi' },
          { label: 'Hectopascals', value: 'hectopascals' },
          { label: 'Millibars', value: 'millibars' },
        ],
      },
    }),
  },
  async run({ auth, propsValue }) {
    return unitConversion.convert({
      token: auth.secret_text,
      quantity: 'pressure',
      value: propsValue.value,
      inputUnit: propsValue.inputUnit,
      outputUnit: propsValue.outputUnit,
    });
  },
});
