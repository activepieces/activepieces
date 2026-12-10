import {
  ApFlagId,
  FileResponseInterface,
  FormInput,
  FormInputType,
  FormResponse,
  HumanInputFormResultTypes,
  HumanInputFormResult,
  createKeyForFormInput,
} from '@activepieces/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { t } from 'i18next';
import { CircleCheck } from 'lucide-react';
import { useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useLocation } from 'react-router-dom';
import { z, ZodType } from 'zod';

import { ApMarkdown } from '@/components/custom/markdown';
import { ReadMoreDescription } from '@/components/custom/read-more-description';
import { ShowPoweredBy } from '@/components/custom/show-powered-by';
import { Button } from '@/components/ui/button';
import {
  Form,
  FormControl,
  FormField,
  FormLabel,
  FormItem,
  FormMessage,
  FormError,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { flagsHooks } from '@/hooks/flags-hooks';
import { api } from '@/lib/api';

import { Checkbox } from '../../../components/ui/checkbox';
import { humanInputApi } from '../api/human-input-api';

type ApFormProps = {
  form: FormResponse;
  useDraft: boolean;
};
type FormInputWithName = FormInput & {
  name: string;
};

/**We do this because it was the behaviour in previous versions of Activepieces.*/
const putBackQuotesForInputNames = (
  value: Record<string, unknown>,
  inputs: FormInputWithName[],
) => {
  return inputs.reduce((acc, input) => {
    const key = createKeyForFormInput(input.displayName);
    acc[key] = value[key];
    return acc;
  }, {} as Record<string, unknown>);
};

const createPropertySchema = (input: FormInputWithName): ZodType => {
  switch (input.type) {
    case FormInputType.TOGGLE:
      return z.boolean();
    case FormInputType.TEXT:
    case FormInputType.TEXT_AREA:
      return input.required
        ? z.string().min(1, t('This field is required'))
        : z.string();
    case FormInputType.FILE:
      return input.required
        ? z
            .unknown()
            .refine(
              (value) => value instanceof File,
              t('This field is required'),
            )
        : z.unknown();
  }
};

function buildSchema(inputs: FormInputWithName[]) {
  return {
    properties: z.object(
      inputs.reduce<Record<string, ZodType>>((acc, input) => {
        acc[input.name] = createPropertySchema(input);
        return acc;
      }, {}),
    ),
    defaultValues: inputs.reduce<Record<string, string | boolean>>(
      (acc, input) => {
        acc[input.name] = input.type === FormInputType.TOGGLE ? false : '';
        return acc;
      },
      {},
    ),
  };
}
const isTruthyQueryValue = (value: string) =>
  ['true', '1', 'yes', 'on'].includes(value.toLowerCase());

const handleDownloadFile = (fileBase: FileResponseInterface) => {
  const link = document.createElement('a');
  if ('url' in fileBase) {
    link.href = fileBase.url;
  } else {
    link.download = fileBase.fileName;
    link.href = fileBase.base64Url;
    URL.revokeObjectURL(fileBase.base64Url);
  }
  link.target = '_blank';
  link.rel = 'noreferrer noopener';

  link.click();
};

const ApForm = ({ form, useDraft }: ApFormProps) => {
  const location = useLocation();
  const queryParams = new URLSearchParams(location.search);
  const queryParamsLowerCase = Array.from(queryParams.entries()).reduce(
    (acc, [key, value]) => {
      acc[key.toLowerCase()] = value;
      return acc;
    },
    {} as Record<string, string>,
  );

  const inputs = useRef<FormInputWithName[]>(
    form.props.inputs.map((input) => {
      return {
        ...input,
        name: createKeyForFormInput(input.displayName),
      };
    }),
  );

  const schema = buildSchema(inputs.current);

  const defaultValues = { ...schema.defaultValues };
  inputs.current.forEach((input) => {
    const queryValue = queryParamsLowerCase[input.name.toLowerCase()];
    if (queryValue !== undefined) {
      defaultValues[input.name] =
        input.type === FormInputType.TOGGLE
          ? isTruthyQueryValue(queryValue)
          : queryValue;
    }
  });

  const [markdownResponse, setMarkdownResponse] = useState<string | null>(null);
  const [submitResult, setSubmitResult] = useState<SubmitResult>(null);
  const { data: showPoweredBy } = flagsHooks.useFlag<boolean>(
    ApFlagId.SHOW_POWERED_BY_IN_FORM,
  );
  const reactForm = useForm({
    defaultValues,
    resolver: zodResolver(schema.properties),
  });

  const { mutate, isPending } = useMutation<HumanInputFormResult | null, Error>(
    {
      onMutate: () => setSubmitResult(null),
      mutationFn: async () =>
        humanInputApi.submitForm(
          form,
          useDraft,
          putBackQuotesForInputNames(reactForm.getValues(), inputs.current),
        ),
      onSuccess: (formResult) => {
        switch (formResult?.type) {
          case HumanInputFormResultTypes.MARKDOWN: {
            setMarkdownResponse(formResult.value as string);
            if (formResult.files) {
              formResult.files.forEach((file) => {
                handleDownloadFile(file as FileResponseInterface);
              });
            }
            break;
          }
          case HumanInputFormResultTypes.FILE:
            handleDownloadFile(formResult.value as FileResponseInterface);
            break;
          default:
            setSubmitResult({ kind: 'received' });
            break;
        }
      },
      onError: (error) => {
        const notFound =
          api.isError(error) && error.response?.status === 404;
        setSubmitResult({
          kind: 'error',
          message: notFound
            ? t("This form isn't connected to a published flow anymore. Ask the person who shared it for a new link.")
            : t("Your response couldn't be processed. Try again in a moment."),
        });
        console.error(error);
      },
    },
  );
  return (
    <main className="flex min-h-dvh w-full justify-center bg-gray-2 px-4 py-12 max-sm:px-2 max-sm:py-6">
      <div className="flex w-full max-w-[600px] flex-col gap-4">
        <Form {...reactForm}>
          <form
            noValidate
            onSubmit={(e) => reactForm.handleSubmit(() => mutate())(e)}
            className="flex flex-col rounded-xl border border-gray-6 bg-panel p-8 max-sm:p-6"
          >
            <h1 className="mb-6 text-xl font-semibold tracking-tight text-gray-12 text-balance">
              {form?.title}
            </h1>
                <div className="flex w-full flex-col gap-4">
                  {inputs.current.map((input) => {
                    return (
                      <FormField
                        key={input.name}
                        control={reactForm.control}
                        name={input.name}
                        render={({ field }) => (
                          <>
                            {input.type === FormInputType.TOGGLE && (
                              <FormItem className="flex flex-col gap-2 space-y-0">
                                <div className="flex items-center gap-2">
                                  <FormControl>
                                    <Checkbox
                                      id={input.name}
                                      data-testid={`form-field-${input.name}`}
                                      onCheckedChange={(e) => field.onChange(e)}
                                      checked={field.value === true}
                                    ></Checkbox>
                                  </FormControl>
                                  <FormLabel
                                    htmlFor={input.name}
                                    className="flex items-center gap-1"
                                    showRequiredIndicator={input.required}
                                  >
                                    {input.displayName}
                                  </FormLabel>
                                </div>
                                {input.description && (
                                  <ReadMoreDescription
                                    text={input.description}
                                  />
                                )}
                                <FormMessage />
                              </FormItem>
                            )}
                            {input.type !== FormInputType.TOGGLE && (
                              <FormItem className="flex flex-col gap-2 space-y-0">
                                <FormLabel
                                  htmlFor={input.name}
                                  className="flex items-center gap-1"
                                  showRequiredIndicator={input.required}
                                >
                                  {input.displayName}
                                </FormLabel>
                                {input.type === FormInputType.TEXT_AREA && (
                                  <FormControl>
                                    <Textarea
                                      {...field}
                                      name={input.name}
                                      id={input.name}
                                      data-testid={`form-field-${input.name}`}
                                      onChange={field.onChange}
                                      value={String(field.value ?? '')}
                                    />
                                  </FormControl>
                                )}
                                {input.type === FormInputType.TEXT && (
                                  <FormControl>
                                    <Input
                                      {...field}
                                      onChange={field.onChange}
                                      id={input.name}
                                      name={input.name}
                                      data-testid={`form-field-${input.name}`}
                                      value={String(field.value ?? '')}
                                    />
                                  </FormControl>
                                )}
                                {input.type === FormInputType.FILE && (
                                  <FormControl>
                                    <Input
                                      name={input.name}
                                      id={input.name}
                                      data-testid={`form-field-${input.name}`}
                                      onChange={(e) => {
                                        const file = e.target.files?.[0];
                                        if (file) {
                                          field.onChange(file);
                                        }
                                      }}
                                      type="file"
                                    />
                                  </FormControl>
                                )}
                                {input.description && (
                                  <ReadMoreDescription
                                    text={input.description}
                                  />
                                )}
                                <FormMessage />
                              </FormItem>
                            )}
                          </>
                        )}
                      />
                    );
                  })}
                </div>
                {submitResult?.kind === 'error' && (
                  <FormError role="alert" className="mt-4">
                    {submitResult.message}
                  </FormError>
                )}
                {submitResult?.kind === 'received' && (
                  <p
                    role="status"
                    className="mt-4 flex items-center gap-1.5 text-sm text-success-11"
                  >
                    <CircleCheck className="size-4 shrink-0" aria-hidden />
                    {t('Response sent')}
                  </p>
                )}
                <Button
                  type="submit"
                  size="lg"
                  className="mt-6 w-full"
                  loading={isPending}
                  data-testid="form-submit"
                >
                  {t('Submit')}
                </Button>

                {markdownResponse && (
                  <div
                    className="mt-6 border-t border-gray-6 pt-6"
                    data-testid="form-response"
                  >
                    <ApMarkdown markdown={markdownResponse} />
                  </div>
                )}
          </form>
        </Form>
        <ShowPoweredBy position="static" show={showPoweredBy ?? false} />
      </div>
    </main>
  );
};

ApForm.displayName = 'ApForm';
export { ApForm };

type SubmitResult =
  | null
  | { kind: 'received' }
  | { kind: 'error'; message: string };
