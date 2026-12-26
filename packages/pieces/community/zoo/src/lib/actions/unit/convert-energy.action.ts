import { createAction, Property } from '@activepieces/pieces-framework';
import { zooAuth } from '../../auth'
import { unitConversion } from '../../common/unit-conversion';

export const convertEnergyAction = createAction({
  name: 'convert_energy',
  classification: 'READ',
  displayName: 'Convert Energy',
  description: 'Convert energy measurements between different units',
  audience: 'both',
  aiMetadata: { description: 'Convert a single energy value between units such as joules, kilocalories, watt-hours, kilowatt-hours, BTU, and electronvolts. Use only for energy; other quantities have their own dedicated convert actions. Read-only calculation that returns the same result for the same inputs.', idempotent: true },
  auth: zooAuth,
  // category: 'Unit Conversion',
  propertyGroups: [{ key: 'conversion', display: 'section', label: 'Conversion', icon: 'sliders', props: ['value', 'inputUnit', 'outputUnit'] }],
  props: {
    value: Property.Number({
      displayName: 'Value',
      required: true,
      description: 'The energy value to convert',
    }),
    inputUnit: Property.StaticDropdown({
      displayName: 'Input Unit',
      required: true,
      width: 'half',
      options: {
        options: [
          { label: 'Joules', value: 'J' },
          { label: 'Kilocalories', value: 'kcal' },
          { label: 'Watt Hours', value: 'Wh' },
          { label: 'Kilowatt Hours', value: 'kWh' },
          { label: 'British Thermal Units', value: 'BTU' },
          { label: 'Electronvolts', value: 'electronvolts' },
        ],
      },
    }),
    outputUnit: Property.StaticDropdown({
      displayName: 'Output Unit',
      required: true,
      width: 'half',
      options: {
        options: [
          { label: 'Joules', value: 'J' },
          { label: 'Kilocalories', value: 'kcal' },
          { label: 'Watt Hours', value: 'Wh' },
          { label: 'Kilowatt Hours', value: 'kWh' },
          { label: 'British Thermal Units', value: 'BTU' },
          { label: 'Electronvolts', value: 'electronvolts' },
        ],
      },
    }),
  },
  async run({ auth, propsValue }) {
    return unitConversion.convert({
      token: auth.secret_text,
      quantity: 'energy',
      value: propsValue.value,
      inputUnit: propsValue.inputUnit,
      outputUnit: propsValue.outputUnit,
    });
  },
});
