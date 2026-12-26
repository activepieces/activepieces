import { createAction, Property } from '@activepieces/pieces-framework';
import { zooAuth } from '../../auth'
import { unitConversion } from '../../common/unit-conversion';

export const convertVolumeAction = createAction({
  name: 'convert_volume',
  classification: 'READ',
  displayName: 'Convert Volume',
  description: 'Convert volume measurements between different units',
  audience: 'both',
  aiMetadata: { description: 'Convert a single volume value between units such as cubic meters/feet/inches/millimeters/centimeters/yards, liters, milliliters, US gallons, and US fluid ounces. Use only for volume; other quantities have their own dedicated convert actions. Read-only calculation that returns the same result for the same inputs.', idempotent: true },
  auth: zooAuth,
  // category: 'Unit Conversion',
  propertyGroups: [{ key: 'conversion', display: 'section', label: 'Conversion', icon: 'sliders', props: ['value', 'inputUnit', 'outputUnit'] }],
  props: {
    value: Property.Number({
      displayName: 'Value',
      required: true,
      description: 'The volume value to convert',
    }),
    inputUnit: Property.StaticDropdown({
      displayName: 'Input Unit',
      required: true,
      width: 'half',
      options: {
        options: [
          { label: 'Cubic Meters', value: 'm3' },
          { label: 'Cubic Feet', value: 'ft3' },
          { label: 'Cubic Inches', value: 'in3' },
          { label: 'Liters', value: 'L' },
          { label: 'US Gallons', value: 'gal' },
          { label: 'Milliliters', value: 'mL' },
          { label: 'US Fluid Ounces', value: 'fl_oz' },
          { label: 'Cubic Millimeters', value: 'mm3' },
          { label: 'Cubic Centimeters', value: 'cm3' },
          { label: 'Cubic Yards', value: 'yd3' },
        ],
      },
    }),
    outputUnit: Property.StaticDropdown({
      displayName: 'Output Unit',
      required: true,
      width: 'half',
      options: {
        options: [
          { label: 'Cubic Meters', value: 'm3' },
          { label: 'Cubic Feet', value: 'ft3' },
          { label: 'Cubic Inches', value: 'in3' },
          { label: 'Liters', value: 'L' },
          { label: 'US Gallons', value: 'gal' },
          { label: 'Milliliters', value: 'mL' },
          { label: 'US Fluid Ounces', value: 'fl_oz' },
          { label: 'Cubic Millimeters', value: 'mm3' },
          { label: 'Cubic Centimeters', value: 'cm3' },
          { label: 'Cubic Yards', value: 'yd3' },
        ],
      },
    }),
  },
  async run({ auth, propsValue }) {
    return unitConversion.convert({
      token: auth.secret_text,
      quantity: 'volume',
      value: propsValue.value,
      inputUnit: propsValue.inputUnit,
      outputUnit: propsValue.outputUnit,
    });
  },
});
