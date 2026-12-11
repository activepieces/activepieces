import { Property } from '@activepieces/pieces-framework';

const STATES: { label: string; value: string }[] = [
  ['Alabama', 'AL'], ['Alaska', 'AK'], ['Arizona', 'AZ'], ['Arkansas', 'AR'], ['California', 'CA'],
  ['Colorado', 'CO'], ['Connecticut', 'CT'], ['Delaware', 'DE'], ['District of Columbia', 'DC'],
  ['Florida', 'FL'], ['Georgia', 'GA'], ['Hawaii', 'HI'], ['Idaho', 'ID'], ['Illinois', 'IL'],
  ['Indiana', 'IN'], ['Iowa', 'IA'], ['Kansas', 'KS'], ['Kentucky', 'KY'], ['Louisiana', 'LA'],
  ['Maine', 'ME'], ['Maryland', 'MD'], ['Massachusetts', 'MA'], ['Michigan', 'MI'], ['Minnesota', 'MN'],
  ['Mississippi', 'MS'], ['Missouri', 'MO'], ['Montana', 'MT'], ['Nebraska', 'NE'], ['Nevada', 'NV'],
  ['New Hampshire', 'NH'], ['New Jersey', 'NJ'], ['New Mexico', 'NM'], ['New York', 'NY'],
  ['North Carolina', 'NC'], ['North Dakota', 'ND'], ['Ohio', 'OH'], ['Oklahoma', 'OK'], ['Oregon', 'OR'],
  ['Pennsylvania', 'PA'], ['Rhode Island', 'RI'], ['South Carolina', 'SC'], ['South Dakota', 'SD'],
  ['Tennessee', 'TN'], ['Texas', 'TX'], ['Utah', 'UT'], ['Vermont', 'VT'], ['Virginia', 'VA'],
  ['Washington', 'WA'], ['West Virginia', 'WV'], ['Wisconsin', 'WI'], ['Wyoming', 'WY'],
].map(([label, value]) => ({ label: `${label} (${value})`, value }));

const COVERAGE_HINT = 'Coverage varies by state and by check: run Get Coverage to see what each state supports. A state that is not covered returns a clear "not covered" error instead of guessed data.';

function state<R extends boolean>({
  displayName,
  description,
  required,
  coverageHint = true,
}: {
  displayName: string;
  description: string;
  required: R;
  coverageHint?: boolean;
}) {
  return Property.StaticDropdown<string, R>({
    displayName,
    description: coverageHint ? `${description} ${COVERAGE_HINT}` : description,
    required,
    options: { disabled: false, options: STATES },
  });
}

function states({ displayName, description }: { displayName: string; description: string }) {
  return Property.StaticMultiSelectDropdown({
    displayName,
    description: `${description} ${COVERAGE_HINT}`,
    required: false,
    options: { disabled: false, options: STATES },
  });
}

function includeInactive() {
  return Property.Checkbox({
    displayName: 'Include Lapsed and Terminated',
    description: 'Turn off to get active filings only. Lapsed and terminated filings show lending history.',
    required: false,
    defaultValue: true,
  });
}

export const clerkfieldProps = {
  state,
  states,
  includeInactive,
};

export const STATE_CODES = STATES.map((option) => option.value);
