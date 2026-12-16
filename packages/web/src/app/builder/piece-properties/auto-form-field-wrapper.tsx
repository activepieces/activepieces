import {
  PieceAuthProperty,
  PieceProperty,
  PropertyType,
} from '@activepieces/pieces-framework';
import {
  FlowAction,
  FlowTrigger,
  PropertyExecutionType,
} from '@activepieces/shared';
import { t } from 'i18next';
import { AlertTriangle, Calendar, File } from 'lucide-react';
import React from 'react';
import { ErrorBoundary } from 'react-error-boundary';
import { ControllerRenderProps, useFormContext } from 'react-hook-form';

import { clipboardUtils } from '@/components/custom/clipboard/use-copy-to-clipboard';
import { ReadMoreDescription } from '@/components/custom/read-more-description';
import { Button } from '@/components/ui/button';
import { FormItem, FormLabel } from '@/components/ui/form';
import { RequiredFieldAsterisk } from '@/components/ui/label';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { formUtils } from '@/features/pieces';
import { cn } from '@/lib/utils';

import { useOptionalBuilderStateContext } from '../builder-hooks';
import { changeVersionUtils } from '../step-settings/update-piece-version-dialog/update-piece-version-utils';

import { ArrayPiecePropertyInInlineItemMode } from './array-property-in-inline-item-mode';
import { DynamicValueToggleButton } from './dynamic-value-toggle-button';
import { FormFieldMentionInput } from './text-input-with-mentions';

function AutoFormFieldWrapper({
  placeBeforeLabelText = false,
  hideLabel,
  hideDescription,
  children,
  allowDynamicValues,
  propertyName,
  inputName,
  property,
  disabled,
  field,
  dynamicInputModeToggled,
  //we have to pass this prop, because props inside custom auth can be secret text, which means their labels will become (Connection)
  isForConnectionSelect = false,
}: AutoFormFieldWrapperProps) {
  const isArrayProperty =
    !isPieceAuthProperty(property) && property.type === PropertyType.ARRAY;
  const isAuthProperty = isForConnectionSelect || Array.isArray(property);
  const versionChangeIssue = useOptionalBuilderStateContext((state) =>
    state.versionChangeMarks?.stepName === state.selectedStep
      ? state.versionChangeMarks.issues.find(
          (issue) => `settings.input.${issue.propertyName}` === inputName,
        )
      : undefined,
  );
  return (
    <AutoFormFielWrapperErrorBoundary
      field={field}
      property={property ?? null}
      dynamicInputModeToggled={dynamicInputModeToggled}
    >
      <FormItem className="flex flex-col">
        {(!hideLabel || placeBeforeLabelText) && (
          <FormLabel className="flex items-center gap-1 h-7.5 max-h-7.5">
            {placeBeforeLabelText && !dynamicInputModeToggled && children}
            <div className={cn(!placeBeforeLabelText && 'pt-1')}>
              <span>
                {isAuthProperty ? t('Connection') : property.displayName}
              </span>{' '}
              {(isAuthProperty || property.required) && (
                <RequiredFieldAsterisk />
              )}
            </div>
            {property && !isAuthProperty && (
              <PropertyTypeTooltip property={property} />
            )}

            <span className="grow"></span>
            {allowDynamicValues && (
              <DynamicValueToggle
                propertyName={propertyName}
                inputName={inputName}
                property={property}
                disabled={disabled}
                isToggled={dynamicInputModeToggled ?? false}
              />
            )}
          </FormLabel>
        )}
        {dynamicInputModeToggled && !isArrayProperty && (
          <FormFieldMentionInput
            disabled={disabled}
            onChange={field.onChange}
            initialValue={field.value ?? null}
            ariaLabel={isAuthProperty ? t('Connection') : property.displayName}
          />
        )}

        {isArrayProperty && dynamicInputModeToggled && (
          <ArrayPiecePropertyInInlineItemMode
            disabled={disabled}
            arrayProperties={property.properties}
            inputName={inputName}
            onChange={field.onChange}
            value={field.value ?? null}
          />
        )}

        {!placeBeforeLabelText && !dynamicInputModeToggled && (
          <div>{children}</div>
        )}
        {!isForConnectionSelect &&
          !hideDescription &&
          !Array.isArray(property) &&
          property.description && (
            <ReadMoreDescription text={property.description} />
          )}
        {versionChangeIssue && (
          <p className="flex items-start gap-1.5 text-xs text-warning-11 break-words">
            <AlertTriangle className="size-3.5 shrink-0 mt-px" />
            {changeVersionUtils.getVersionChangeIssueMessage(
              versionChangeIssue,
            )}
          </p>
        )}
      </FormItem>
    </AutoFormFielWrapperErrorBoundary>
  );
}

function AutoFormFielWrapperErrorBoundary({
  children,
  field,
  property,
  dynamicInputModeToggled,
}: AutoFormFielWrapperErrorBoundaryProps) {
  return (
    <ErrorBoundary
      fallbackRender={() => (
        <div className="text-sm  flex items-center justify-between">
          <div className="text-danger-11">
            {t('input value is invalid, please contact support')}
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              clipboardUtils.copy({
                value: {
                  stringifiedValue: stringifyValue(field.value),
                  property,
                  dynamicInputModeToggled,
                  disabled: field.disabled,
                },
              })
            }
          >
            {t('Info')}
          </Button>
        </div>
      )}
    >
      {children}
    </ErrorBoundary>
  );
}

export function getValueForInputOnDynamicToggleChange(
  property: PieceProperty | PieceAuthProperty[],
  newMode: PropertyExecutionType,
  currentValue: unknown,
) {
  const isAuthProperty = isPieceAuthProperty(property);
  switch (newMode) {
    case PropertyExecutionType.DYNAMIC: {
      if (!isAuthProperty && property.type === PropertyType.ARRAY) {
        return formUtils.getDefaultPropertyValue({
          property,
          dynamicInputModeToggled: true,
        });
      }
      //to show what the selected value is for dropdowns
      if (
        typeof currentValue === 'string' ||
        typeof currentValue === 'number'
      ) {
        return currentValue;
      }
      if (currentValue === null) {
        return '';
      }
      return JSON.stringify(currentValue);
    }
    case PropertyExecutionType.MANUAL: {
      if (isAuthProperty) {
        return '';
      }
      return (
        formUtils.parseDynamicValue({
          property,
          value: currentValue,
        }) ??
        formUtils.getDefaultPropertyValue({
          property,
          dynamicInputModeToggled: false,
        })
      );
    }
  }
}

function DynamicValueToggle({
  propertyName,
  inputName,
  property,
  disabled,
  isToggled,
}: DynamicValueToggleProps) {
  const form = useFormContext<FlowAction | FlowTrigger>();
  function updatePropertySettings(mode: PropertyExecutionType) {
    const propertySettingsForSingleProperty = {
      ...form.getValues().settings?.propertySettings?.[propertyName],
      type: mode,
    };
    form.setValue(
      `settings.propertySettings.${propertyName}`,
      propertySettingsForSingleProperty,
      {
        shouldValidate: true,
      },
    );
  }
  function handleDynamicValueToggleChange(mode: PropertyExecutionType) {
    updatePropertySettings(mode);
    if (isInputNameLiteral(inputName)) {
      const currentValue = form.getValues(inputName);
      const newValue = getValueForInputOnDynamicToggleChange(
        property,
        mode,
        currentValue,
      );
      form.setValue(inputName, newValue, {
        shouldValidate: true,
      });
    } else {
      throw new Error(
        'inputName is not a member of step settings input, you might be using dynamic properties where you should not',
      );
    }
  }
  return (
    <DynamicValueToggleButton
      pressed={isToggled}
      onPressedChange={(newIsToggled) =>
        handleDynamicValueToggleChange(
          newIsToggled
            ? PropertyExecutionType.DYNAMIC
            : PropertyExecutionType.MANUAL,
        )
      }
      disabled={disabled}
    />
  );
}
function PropertyTypeTooltip({ property }: { property: PieceProperty }) {
  if (
    property.type !== PropertyType.FILE &&
    property.type !== PropertyType.DATE_TIME
  ) {
    return null;
  }

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {property.type === PropertyType.FILE ? (
          <File className="w-4 h-4 stroke-gray-12/55"></File>
        ) : (
          property.type === PropertyType.DATE_TIME && (
            <Calendar className="w-4 h-4 stroke-gray-12/55"></Calendar>
          )
        )}
      </TooltipTrigger>
      <TooltipContent side="bottom">
        <>
          {property.type === PropertyType.FILE &&
            t('File Input i.e a url or file passed from a previous step')}
          {property.type === PropertyType.DATE_TIME &&
            t('Date Input must comply with ISO 8601 format')}
        </>
      </TooltipContent>
    </Tooltip>
  );
}
function stringifyValue(value: unknown) {
  try {
    if (typeof value === 'string' || typeof value === 'number') {
      return value;
    }
    return JSON.stringify(value);
  } catch (e) {
    return value;
  }
}

AutoFormFieldWrapper.displayName = 'AutoFormFieldWrapper';

export { AutoFormFieldWrapper };

type DynamicValueToggleProps = {
  propertyName: string;
  inputName: string;
  property: PieceProperty | PieceAuthProperty[];
  disabled: boolean;
  isToggled: boolean;
};

type AutoFormFieldWrapperProps = {
  children: React.ReactNode;
  hideLabel?: boolean;
  hideDescription?: boolean;
  allowDynamicValues: boolean;
  propertyName: string;
  placeBeforeLabelText?: boolean;
  disabled: boolean;
  field: ControllerRenderProps<any, string>;
  inputName: string;
  dynamicInputModeToggled?: boolean;
  property: PieceProperty | PieceAuthProperty[];
  isForConnectionSelect?: boolean;
};
type AutoFormFielWrapperErrorBoundaryProps = {
  children: React.ReactNode;
  field: ControllerRenderProps;
  property: PieceProperty | PieceAuthProperty[] | null;
  dynamicInputModeToggled?: boolean;
};
function isInputNameLiteral(
  inputName: string,
): inputName is `settings.input.${string}` {
  return inputName.match(/settings\.input\./) !== null;
}
function isPieceAuthProperty(
  property: PieceProperty | PieceAuthProperty[],
): property is PieceAuthProperty[] {
  const authPropertyTypes = [
    PropertyType.SECRET_TEXT,
    PropertyType.BASIC_AUTH,
    PropertyType.OAUTH2,
    PropertyType.CUSTOM_AUTH,
  ];
  return (
    Array.isArray(property) ||
    authPropertyTypes.some((authType) => property.type === authType)
  );
}
