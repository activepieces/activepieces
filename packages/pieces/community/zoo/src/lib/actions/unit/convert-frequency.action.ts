import { createAction, Property } from '@activepieces/pieces-framework';
import { zooAuth } from '../../auth'
import { unitConversion } from '../../common/unit-conversion';

export const convertFrequencyAction = createAction({
  name: 'convert_frequency',
  classification: 'READ',
  displayName: 'Convert Frequency',
  description: 'Convert frequency measurements between different units',
  audience: 'both',
  aiMetadata: { description: 'Convert a single frequency value between hertz, kilohertz, megahertz, gigahertz, terahertz, millihertz, microhertz, and nanohertz. Use only for frequency; other quantities have their own dedicated convert actions. Read-only calculation that returns the same result for the same inputs.', idempotent: true },
  auth: zooAuth,
  // category: 'Unit Conversion',
  propertyGroups: [{ key: 'conversion', display: 'section', label: 'Conversion', icon: 'sliders', props: ['value', 'inputUnit', 'outputUnit'] }],
  props: {
    value: Property.Number({
      displayName: 'Value',
      required: true,
      description: 'The frequency value to convert',
    }),
    inputUnit: Property.StaticDropdown({
      displayName: 'Input Unit',
      required: true,
      width: 'half',
      options: {
        options: [
          { label: 'Hertz', value: 'Hz' },
          { label: 'Kilohertz', value: 'kHz' },
          { label: 'Megahertz', value: 'MHz' },
          { label: 'Gigahertz', value: 'GHz' },
          { label: 'Terahertz', value: 'terahertz' },
          { label: 'Millihertz', value: 'millihertz' },
          { label: 'Microhertz', value: 'microhertz' },
          { label: 'Nanohertz', value: 'nanohertz' },
        ],
      },
    }),
    outputUnit: Property.StaticDropdown({
      displayName: 'Output Unit',
      required: true,
      width: 'half',
      options: {
        options: [
          { label: 'Hertz', value: 'Hz' },
          { label: 'Kilohertz', value: 'kHz' },
          { label: 'Megahertz', value: 'MHz' },
          { label: 'Gigahertz', value: 'GHz' },
          { label: 'Terahertz', value: 'terahertz' },
          { label: 'Millihertz', value: 'millihertz' },
          { label: 'Microhertz', value: 'microhertz' },
          { label: 'Nanohertz', value: 'nanohertz' },
        ],
      },
    }),
  },
  async run({ auth, propsValue }) {
    return unitConversion.convert({
      token: auth.secret_text,
      quantity: 'frequency',
      value: propsValue.value,
      inputUnit: propsValue.inputUnit,
      outputUnit: propsValue.outputUnit,
    });
  },
});
