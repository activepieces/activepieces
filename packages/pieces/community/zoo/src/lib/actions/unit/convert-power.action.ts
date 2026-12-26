import { createAction, Property } from '@activepieces/pieces-framework';
import { zooAuth } from '../../auth'
import { unitConversion } from '../../common/unit-conversion';

export const convertPowerAction = createAction({
  name: 'convert_power',
  classification: 'READ',
  displayName: 'Convert Power',
  description: 'Convert power measurements between different units',
  audience: 'both',
  aiMetadata: { description: 'Convert a power value between units (watts, kilowatts, horsepower, metric horsepower, BTU per minute, milliwatts, or microwatts) using Zoo\'s unit conversion API. Read-only and deterministic for the same inputs. Pick the power-specific action when converting power quantities rather than other unit types.', idempotent: true },
  auth: zooAuth,
  // category: 'Unit Conversion',
  propertyGroups: [{ key: 'conversion', display: 'section', label: 'Conversion', icon: 'sliders', props: ['value', 'inputUnit', 'outputUnit'] }],
  props: {
    value: Property.Number({
      displayName: 'Value',
      required: true,
      description: 'The power value to convert',
    }),
    inputUnit: Property.StaticDropdown({
      displayName: 'Input Unit',
      required: true,
      width: 'half',
      options: {
        options: [
          { label: 'Watts', value: 'W' },
          { label: 'Kilowatts', value: 'kW' },
          { label: 'Horsepower', value: 'hp' },
          { label: 'Metric Horsepower', value: 'metric_horsepower' },
          { label: 'BTU per Minute', value: 'btu_per_minute' },
          { label: 'Milliwatts', value: 'milliwatts' },
          { label: 'Microwatts', value: 'microwatts' },
        ],
      },
    }),
    outputUnit: Property.StaticDropdown({
      displayName: 'Output Unit',
      required: true,
      width: 'half',
      options: {
        options: [
          { label: 'Watts', value: 'W' },
          { label: 'Kilowatts', value: 'kW' },
          { label: 'Horsepower', value: 'hp' },
          { label: 'Metric Horsepower', value: 'metric_horsepower' },
          { label: 'BTU per Minute', value: 'btu_per_minute' },
          { label: 'Milliwatts', value: 'milliwatts' },
          { label: 'Microwatts', value: 'microwatts' },
        ],
      },
    }),
  },
  async run({ auth, propsValue }) {
    return unitConversion.convert({
      token: auth.secret_text,
      quantity: 'power',
      value: propsValue.value,
      inputUnit: propsValue.inputUnit,
      outputUnit: propsValue.outputUnit,
    });
  },
});
