import { createAction, Property } from '@activepieces/pieces-framework';
import { zooAuth } from '../../auth'
import { unitConversion } from '../../common/unit-conversion';

export const convertAreaAction = createAction({
  name: 'convert_area',
  classification: 'READ',
  displayName: 'Convert Area',
  description: 'Convert area measurements between different units',
  audience: 'both',
  aiMetadata: { description: 'Convert a single area value between units such as square meters/feet/inches/yards/kilometers/centimeters/decimeters/millimeters. Use only for area; other quantities have their own dedicated convert actions. Read-only calculation that returns the same result for the same inputs.', idempotent: true },
  auth: zooAuth,
  // category: 'Unit Conversion',
  propertyGroups: [{ key: 'conversion', display: 'section', label: 'Conversion', icon: 'sliders', props: ['value', 'inputUnit', 'outputUnit'] }],
  props: {
    value: Property.Number({
      displayName: 'Value',
      required: true,
      description: 'The area value to convert',
    }),
    inputUnit: Property.StaticDropdown({
      displayName: 'Input Unit',
      required: true,
      width: 'half',
      options: {
        options: [
          { label: 'Square Meters', value: 'm2' },
          { label: 'Square Feet', value: 'ft2' },
          { label: 'Square Inches', value: 'in2' },
          { label: 'Square Yards', value: 'yd2' },
          { label: 'Square Kilometers', value: 'km2' },
          { label: 'Square Centimeters', value: 'cm2' },
          { label: 'Square Decimeters', value: 'dm2' },
          { label: 'Square Millimeters', value: 'mm2' },
        ],
      },
    }),
    outputUnit: Property.StaticDropdown({
      displayName: 'Output Unit',
      required: true,
      width: 'half',
      options: {
        options: [
          { label: 'Square Meters', value: 'm2' },
          { label: 'Square Feet', value: 'ft2' },
          { label: 'Square Inches', value: 'in2' },
          { label: 'Square Yards', value: 'yd2' },
          { label: 'Square Kilometers', value: 'km2' },
          { label: 'Square Centimeters', value: 'cm2' },
          { label: 'Square Decimeters', value: 'dm2' },
          { label: 'Square Millimeters', value: 'mm2' },
        ],
      },
    }),
  },
  async run({ auth, propsValue }) {
    return unitConversion.convert({
      token: auth.secret_text,
      quantity: 'area',
      value: propsValue.value,
      inputUnit: propsValue.inputUnit,
      outputUnit: propsValue.outputUnit,
    });
  },
});
