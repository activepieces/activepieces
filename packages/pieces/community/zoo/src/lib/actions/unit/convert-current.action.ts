import { createAction, Property } from '@activepieces/pieces-framework';
import { zooAuth } from '../../auth'
import { unitConversion } from '../../common/unit-conversion';

export const convertCurrentAction = createAction({
  name: 'convert_current',
  classification: 'READ',
  displayName: 'Convert Current',
  description: 'Convert electrical current measurements between different units',
  audience: 'both',
  aiMetadata: { description: 'Convert a single electrical current value between amperes, milliamperes, microamperes, and nanoamperes. Use only for electrical current; other quantities have their own dedicated convert actions. Read-only calculation that returns the same result for the same inputs.', idempotent: true },
  auth: zooAuth,
  // category: 'Unit Conversion',
  propertyGroups: [{ key: 'conversion', display: 'section', label: 'Conversion', icon: 'sliders', props: ['value', 'inputUnit', 'outputUnit'] }],
  props: {
    value: Property.Number({
      displayName: 'Value',
      required: true,
      description: 'The current value to convert',
    }),
    inputUnit: Property.StaticDropdown({
      displayName: 'Input Unit',
      required: true,
      width: 'half',
      options: {
        options: [
          { label: 'Amperes', value: 'A' },
          { label: 'Milliamperes', value: 'mA' },
          { label: 'Microamperes', value: 'microamperes' },
          { label: 'Nanoamperes', value: 'nanoamperes' },
        ],
      },
    }),
    outputUnit: Property.StaticDropdown({
      displayName: 'Output Unit',
      required: true,
      width: 'half',
      options: {
        options: [
          { label: 'Amperes', value: 'A' },
          { label: 'Milliamperes', value: 'mA' },
          { label: 'Microamperes', value: 'microamperes' },
          { label: 'Nanoamperes', value: 'nanoamperes' },
        ],
      },
    }),
  },
  async run({ auth, propsValue }) {
    return unitConversion.convert({
      token: auth.secret_text,
      quantity: 'current',
      value: propsValue.value,
      inputUnit: propsValue.inputUnit,
      outputUnit: propsValue.outputUnit,
    });
  },
});
