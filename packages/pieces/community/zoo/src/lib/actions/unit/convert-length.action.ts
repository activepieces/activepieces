import { createAction, Property } from '@activepieces/pieces-framework';
import { zooAuth } from '../../auth'
import { unitConversion } from '../../common/unit-conversion';

export const convertLengthAction = createAction({
  name: 'convert_length',
  classification: 'READ',
  displayName: 'Convert Length',
  description: 'Convert length measurements between different units',
  audience: 'both',
  aiMetadata: { description: 'Convert a single length value between units such as meters, centimeters, millimeters, inches, feet, and yards. Use only for length/distance; other quantities have their own dedicated convert actions. Read-only calculation that returns the same result for the same inputs.', idempotent: true },
  auth: zooAuth,
  // category: 'Unit Conversion',
  propertyGroups: [{ key: 'conversion', display: 'section', label: 'Conversion', icon: 'sliders', props: ['value', 'inputUnit', 'outputUnit'] }],
  props: {
    value: Property.Number({
      displayName: 'Value',
      required: true,
      description: 'The length value to convert',
    }),
    inputUnit: Property.StaticDropdown({
      displayName: 'Input Unit',
      required: true,
      width: 'half',
      options: {
        options: [
          { label: 'Meters', value: 'm' },
          { label: 'Centimeters', value: 'cm' },
          { label: 'Millimeters', value: 'mm' },
          { label: 'Inches', value: 'in' },
          { label: 'Feet', value: 'ft' },
          { label: 'Yards', value: 'yd' },
        ],
      },
    }),
    outputUnit: Property.StaticDropdown({
      displayName: 'Output Unit',
      required: true,
      width: 'half',
      options: {
        options: [
          { label: 'Meters', value: 'm' },
          { label: 'Centimeters', value: 'cm' },
          { label: 'Millimeters', value: 'mm' },
          { label: 'Inches', value: 'in' },
          { label: 'Feet', value: 'ft' },
          { label: 'Yards', value: 'yd' },
        ],
      },
    }),
  },
  async run({ auth, propsValue }) {
    return unitConversion.convert({
      token: auth.secret_text,
      quantity: 'length',
      value: propsValue.value,
      inputUnit: propsValue.inputUnit,
      outputUnit: propsValue.outputUnit,
    });
  },
});
