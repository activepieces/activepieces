import { Property } from '@activepieces/pieces-framework';

function triStateProp({
  displayName,
  description,
}: {
  displayName: string;
  description: string;
}) {
  return Property.StaticDropdown<boolean | string, false>({
    displayName,
    description,
    required: false,
    options: {
      disabled: false,
      options: [
        { label: 'Yes', value: true },
        { label: 'No', value: false },
        { label: 'Leave unchanged', value: 'unchanged' },
      ],
    },
  });
}

export const stripeAiProps = { triStateProp };
