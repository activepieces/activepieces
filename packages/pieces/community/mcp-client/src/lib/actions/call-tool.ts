import {
  createAction,
  InputProperty,
  InputPropertyMap,
  Property,
  tryCatch,
} from '@activepieces/pieces-framework';
import { mcpAuth } from '../auth';
import { mcpClient, McpToolInfo } from '../common/client';

export const callTool = createAction({
  auth: mcpAuth,
  name: 'call-tool',
  classification: 'WRITE',
  displayName: 'Call Tool',
  description: 'Invoke a specific tool on an external MCP server and return its result.',
  audience: 'both',
  aiMetadata: { description: 'Invokes one named tool on the connected external MCP server with arguments matching that tool\'s own input schema; the tool list and its input fields are discovered live from the server, so what is callable varies by which MCP server the connection points at. Use it to call a third-party MCP tool deterministically as a flow step instead of delegating the choice to an LLM. Requires the exact tool name the server exposes, and it fails when the server flags the result as an error. Not idempotent: the effect depends on the remote tool invoked, which may create or mutate data on every call.', idempotent: false },
  props: {
    tool: Property.Dropdown<string, true, typeof mcpAuth>({
      auth: mcpAuth,
      displayName: 'Tool',
      description: 'Tool to run, as listed by your MCP server.',
      required: true,
      refreshers: [],
      options: async ({ auth }) => {
        if (!auth) {
          return { disabled: true, placeholder: 'Connect an MCP server first', options: [] };
        }
        try {
          const tools = await mcpClient.listTools(auth);
          if (tools.length === 0) {
            return { disabled: false, options: [], placeholder: 'This server has no tools' };
          }
          return { options: tools.map((tool) => ({ label: toolLabel(tool), value: tool.name })) };
        } catch (error) {
          return {
            disabled: true,
            placeholder: `Failed to load tools: ${error instanceof Error ? error.message : String(error)}`,
            options: [],
          };
        }
      },
    }),
    args: Property.DynamicProperties({
      auth: mcpAuth,
      displayName: 'Tool Inputs',
      description: 'Inputs of the selected tool, loaded from the server.',
      required: false,
      refreshers: ['tool'],
      props: async ({ auth, tool }): Promise<InputPropertyMap> => {
        if (!auth || !tool) {
          return {};
        }
        try {
          const tools = await mcpClient.listTools(auth);
          const selected = tools.find((candidate) => candidate.name === tool);
          return schemaToProps(selected?.inputSchema);
        } catch {
          return {};
        }
      },
    }),
  },
  async run(context) {
    const { tool, args } = context.propsValue;
    const { data: tools } = await tryCatch(() => mcpClient.listTools(context.auth));
    const selected = tools?.find((candidate) => candidate.name === tool);
    const callArguments = selected
      ? dropEmptyOptionalObjects({ args: args ?? {}, required: selected.inputSchema.required ?? [] })
      : args ?? {};
    const client = await mcpClient.connect(context.auth);
    try {
      const result = await client.callTool({ name: tool, arguments: callArguments });
      if (isErrorResult(result)) {
        throw new Error(extractText(result) || `MCP tool "${tool}" returned an error.`);
      }
      return result;
    } finally {
      await client.close();
    }
  },
});

function toolLabel(tool: McpToolInfo): string {
  const title = (tool.title ?? tool.annotations?.title ?? '').trim();
  return title.length > 0 && title !== tool.name ? `${title} (${tool.name})` : tool.name;
}

function isEmptyPlainObject(value: unknown): boolean {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    Object.keys(value).length === 0
  );
}

function dropEmptyOptionalObjects(params: {
  args: Record<string, unknown>;
  required: string[];
}): Record<string, unknown> {
  const { args, required } = params;
  return Object.fromEntries(
    Object.entries(args).filter(([key, value]) => required.includes(key) || !isEmptyPlainObject(value)),
  );
}

function jsonKindHint(type: string | undefined): string {
  switch (type) {
    case 'array':
      return 'Enter a JSON array.';
    case 'object':
      return 'Enter a JSON object.';
    default:
      return 'Enter a JSON value.';
  }
}

function schemaToProps(schema: McpToolInfo['inputSchema'] | undefined): InputPropertyMap {
  // MCP input schemas are untyped JSON Schema objects; assert the shape at this boundary.
  const properties = schema?.properties as Record<string, JsonSchemaProp> | undefined;
  if (!properties) {
    return {};
  }
  const required = new Set(Array.isArray(schema?.required) ? schema.required : []);
  return Object.fromEntries(
    Object.entries(properties).map(([name, definition]) => [
      name,
      toProperty({ name, def: definition, required: required.has(name) }),
    ]),
  );
}

function toProperty(params: {
  name: string;
  def: JsonSchemaProp;
  required: boolean;
}): InputProperty {
  const { name, def, required } = params;
  const description = typeof def.description === 'string' ? def.description : undefined;
  const type = Array.isArray(def.type) ? def.type.find((entry) => entry !== 'null') : def.type;
  const label = typeof def.title === 'string' && def.title.trim().length > 0 ? def.title : name;
  const example = Array.isArray(def.examples) ? def.examples[0] : undefined;
  const placeholder = typeof example === 'string' ? example : undefined;

  if (Array.isArray(def.enum) && def.enum.length > 0) {
    return Property.StaticDropdown({
      displayName: label,
      description,
      required,
      options: { options: def.enum.map((value) => ({ label: String(value), value })) },
    });
  }

  switch (type) {
    case 'number':
    case 'integer':
      return Property.Number({ displayName: label, description, required });
    case 'boolean':
      return Property.Checkbox({ displayName: label, description, required });
    case 'string':
      return Property.ShortText({ displayName: label, description, placeholder, required });
    default:
      return Property.Json({
        displayName: label,
        description: [description, jsonKindHint(type)].filter(Boolean).join(' '),
        required,
      });
  }
}

function isErrorResult(result: unknown): boolean {
  return (
    typeof result === 'object' && result !== null && 'isError' in result && result.isError === true
  );
}

function extractText(result: unknown): string {
  if (typeof result !== 'object' || result === null || !('content' in result)) {
    return '';
  }
  const content = result.content;
  if (!Array.isArray(content)) {
    return '';
  }
  return content
    .filter(
      (block): block is { type: string; text: string } =>
        typeof block === 'object' &&
        block !== null &&
        block.type === 'text' &&
        typeof block.text === 'string',
    )
    .map((block) => block.text)
    .join('\n');
}

type JsonSchemaProp = {
  type?: string | string[];
  title?: string;
  description?: string;
  enum?: unknown[];
  examples?: unknown[];
};
