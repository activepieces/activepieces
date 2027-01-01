function dropInvalidEmptyObjects({ args, inputSchema }: {
  args: Record<string, unknown>;
  inputSchema: unknown;
}): Record<string, unknown> {
  if (!isRecord(inputSchema) || !isRecord(inputSchema['properties'])) {
    return args;
  }
  const properties = inputSchema['properties'];
  const required = Array.isArray(inputSchema['required']) ? inputSchema['required'] : [];
  return Object.fromEntries(
    Object.entries(args).filter(
      ([key, value]) =>
        !isEmptyObject(value) ||
        required.includes(key) ||
        acceptsEmptyObject({ schema: properties[key], root: inputSchema, depth: 0 }),
    ),
  );
}

function hasEmptyObject(args: Record<string, unknown>): boolean {
  return Object.values(args).some(isEmptyObject);
}

function acceptsEmptyObject({ schema, root, depth }: {
  schema: unknown;
  root: Record<string, unknown>;
  depth: number;
}): boolean {
  if (schema === false) {
    return false;
  }
  if (!isRecord(schema) || depth > MAX_SCHEMA_DEPTH) {
    return true;
  }
  const accepts = (candidate: unknown) => acceptsEmptyObject({ schema: candidate, root, depth: depth + 1 });
  const { type, required, minProperties, anyOf, oneOf, allOf, $ref: ref } = schema;
  if (typeof type === 'string' && type !== 'object') {
    return false;
  }
  if (Array.isArray(type) && !type.includes('object')) {
    return false;
  }
  if (Array.isArray(required) && required.length > 0) {
    return false;
  }
  if (typeof minProperties === 'number' && minProperties > 0) {
    return false;
  }
  if (typeof ref === 'string' && !accepts(resolveRef({ ref, root }))) {
    return false;
  }
  if (Array.isArray(anyOf) && !anyOf.some(accepts)) {
    return false;
  }
  if (Array.isArray(oneOf) && !oneOf.some(accepts)) {
    return false;
  }
  return !Array.isArray(allOf) || allOf.every(accepts);
}

function resolveRef({ ref, root }: { ref: string; root: Record<string, unknown> }): unknown {
  if (!ref.startsWith('#/')) {
    return undefined;
  }
  return ref
    .slice(2)
    .split('/')
    .map((segment) => segment.replace(/~1/g, '/').replace(/~0/g, '~'))
    .reduce<unknown>((node, segment) => (isRecord(node) ? node[segment] : undefined), root);
}

function isEmptyObject(value: unknown): boolean {
  return isRecord(value) && Object.keys(value).length === 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const MAX_SCHEMA_DEPTH = 10;

export const toolArguments = { dropInvalidEmptyObjects, hasEmptyObject };
