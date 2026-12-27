// @vitest-environment jsdom
import { Property } from '@activepieces/pieces-framework';
import { fireEvent, render, screen } from '@testing-library/react';
import { FormProvider, useForm, type UseFormReturn } from 'react-hook-form';
import { describe, expect, it, vi } from 'vitest';

vi.mock('i18next', () => ({ t: (key: string) => key }));
vi.mock('@/app/builder/piece-properties/generic-properties-form', () => ({
  GenericPropertiesForm: () => <div data-testid="row" />,
}));
vi.mock('@/app/builder/piece-properties/text-input-with-mentions', () => ({
  TextInputWithMentions: () => <div data-testid="row" />,
}));

import { ArrayPieceProperty } from '@/app/builder/piece-properties/array-property';

const rowsOfFields = Property.Array({
  displayName: 'Form Data',
  required: true,
  properties: {
    fieldName: Property.ShortText({ displayName: 'Name', required: true }),
  },
});

const plainList = Property.Array({ displayName: 'Tags', required: true });

let form: UseFormReturn<{ data: unknown }> | undefined;

function Harness({
  value,
  arrayProperty,
}: {
  value: unknown;
  arrayProperty: typeof plainList;
}) {
  form = useForm({ defaultValues: { data: value } });
  return (
    <FormProvider {...form}>
      <ArrayPieceProperty
        inputName="data"
        useMentionTextInput={true}
        arrayProperty={arrayProperty}
        disabled={false}
      />
    </FormProvider>
  );
}

describe('ArrayPieceProperty with a value kept from another field type', () => {
  it.each([
    ['an empty JSON body', {}],
    ['a filled JSON body', { email: 'jane.doe@example.com' }],
    ['raw text', '<a/>'],
  ])('lets the user add a row over %s', (_title, value) => {
    render(<Harness value={value} arrayProperty={rowsOfFields} />);
    expect(screen.queryAllByTestId('row')).toHaveLength(0);
    expect(form?.getValues('data')).toEqual(value);

    fireEvent.click(screen.getByRole('button'));

    expect(screen.queryAllByTestId('row')).toHaveLength(1);
    expect(form?.getValues('data')).toEqual([{ fieldName: '' }]);
  });

  it('does not crash a plain list either', () => {
    expect(() =>
      render(<Harness value={{}} arrayProperty={plainList} />),
    ).not.toThrow();
  });

  it('still shows the rows of a list', () => {
    render(
      <Harness
        value={[{ fieldName: 'a' }, { fieldName: 'b' }]}
        arrayProperty={rowsOfFields}
      />,
    );
    expect(screen.queryAllByTestId('row')).toHaveLength(2);
  });
});
