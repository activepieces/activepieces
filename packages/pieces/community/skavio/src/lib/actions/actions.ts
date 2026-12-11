import { ActionContext, ApFile, createAction, InputPropertyMap, Property } from '@activepieces/pieces-framework';
import { skavioAuth } from '../auth';
import { getSkavioJob, runSkavioJob, SkavioResult } from '../common/client';
import { ActionDef, DEFS } from '../common/definitions';

type SkavioContext = ActionContext<typeof skavioAuth, InputPropertyMap>;

/** Stores result files in Activepieces file storage and returns mappable output. */
async function toOutput(ctx: SkavioContext, result: SkavioResult) {
  const { downloads, ...rest } = result;
  const files = [];
  for (const f of downloads) {
    files.push({ name: f.name, size_bytes: f.data.length, file: await ctx.files.write({ fileName: f.name, data: f.data }) });
  }
  return { ...rest, files, file: files[0]?.file, file_name: files[0]?.name };
}

function propsFor(def: ActionDef): InputPropertyMap {
  const props: InputPropertyMap = {};
  if (def.files[1] > 1) {
    props['files'] = Property.Array({
      displayName: 'Files',
      description: `${def.files[0]}–${def.files[1]} files, processed in this order.`,
      required: true,
      properties: { file: Property.File({ displayName: 'File', required: true }) },
    });
  } else {
    props['file'] = Property.File({ displayName: 'File', description: 'Skavio detects the format from the file extension.', required: true });
  }
  if (typeof def.operation !== 'string') {
    const op = def.operation;
    props[op.input] = Property.StaticDropdown({
      displayName: 'Output',
      required: true,
      defaultValue: op.default,
      options: { options: Object.keys(op.map).map((value) => ({ label: value, value })) },
    });
  }
  for (const opt of def.options ?? []) {
    props[opt.key] = Property.StaticDropdown({
      displayName: opt.label,
      required: false,
      defaultValue: opt.default,
      options: { options: opt.choices.map((value) => ({ label: value, value })) },
    });
  }
  props['deleteAfter'] = Property.Checkbox({ displayName: 'Delete from Skavio after download', required: false, defaultValue: true });
  return props;
}

function skavioAction(def: ActionDef) {
  return createAction({
    auth: skavioAuth,
    name: def.key,
    displayName: def.title,
    description: def.description,
    props: propsFor(def),
    async run(ctx) {
      const input = ctx.propsValue as Record<string, unknown>;
      const files = def.files[1] > 1
        ? ((input['files'] as { file: ApFile }[] | undefined) ?? []).map((item) => item.file)
        : [input['file'] as ApFile];
      const result = await runSkavioJob(def, ctx.auth.secret_text, files.map((f) => ({ filename: f.filename, data: f.data })), input);
      return toOutput(ctx, result);
    },
  });
}

export const skavioActions = Object.values(DEFS).map(skavioAction);

export const getJobResult = createAction({
  auth: skavioAuth,
  name: 'get_job_result',
  displayName: 'Get Job Result',
  description: 'Gets a Skavio job by ID and returns its result files when it is completed (use after a long transcription or meeting job).',
  props: { jobId: Property.ShortText({ displayName: 'Job ID', required: true }) },
  async run(ctx) {
    return toOutput(ctx, await getSkavioJob(ctx.auth.secret_text, ctx.propsValue.jobId));
  },
});
