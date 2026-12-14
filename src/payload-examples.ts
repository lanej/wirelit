import { fromJson, toJson, type DescField, type DescMessage, type DescMethod, type JsonValue } from '@bufbuild/protobuf';
import { isReflectList, isReflectMap, isReflectMessage, reflect } from '@bufbuild/protobuf/reflect';
import { symbolId, type SchemaModel } from './schema.js';
import type { GenerateOptions, MethodExample } from './types.js';
import { wellKnownFormats } from './well-known.js';

const openTypes = new Set([
  'google.protobuf.Struct', 'google.protobuf.Value', 'google.protobuf.ListValue', 'google.protobuf.Any',
]);

export function collectPayloadExamples(
  model: SchemaModel,
  methods: ReadonlyMap<DescMethod, MethodExample | undefined>,
  config: Pick<GenerateOptions, 'fieldExamples' | 'openPayloadExceptions'>,
): { examples: Map<DescField, JsonValue>; warnings: string[] } {
  const { fieldExamples: explicit, openPayloadExceptions: exceptions } = config;
  const fields = new Map<string, DescField>();
  for (const type of model.types) {
    if (type.kind !== 'message' || wellKnownFormats.has(type.typeName)) continue;
    for (const field of type.fields) {
      if (field.message && openTypes.has(field.message.typeName)) fields.set(symbolId(field), field);
    }
  }

  if (explicit !== undefined && !isJsonObject(explicit)) {
    throw new Error('fieldExamples must be a JSON object keyed by qualified Protobuf field name.');
  }
  const examples = new Map<DescField, JsonValue>();
  for (const [id, value] of Object.entries(explicit ?? {})) {
    const field = fields.get(id);
    if (!field) throw new Error(`fieldExamples refers to an unknown, unselected, or typed field: ${id}`);
    let normalized: JsonValue | undefined;
    try {
      normalized = normalizeFieldExample(field, value, model.registry);
    } catch (e) {
      throw new Error(`Invalid field example for ${id}: ${e instanceof Error ? e.message : String(e)}`);
    }
    if (normalized === undefined || !showsFieldValue(field, normalized)) throw new Error(`Field example for ${id} must show a concrete payload.`);
    examples.set(field, normalized);
  }

  const missing = new Map<string, string>();
  const exceptionTargets = new Set(fields.keys());
  for (const [method, example] of methods) {
    const id = symbolId(method);
    inspect(method.input, example?.requests ?? [example?.request], `${id}#request`, method.proto.clientStreaming ? 'requests' : 'request');
    inspect(method.output, example?.responses ?? [example?.response], `${id}#response`, method.proto.serverStreaming ? 'responses' : 'response');
  }
  for (const [id, field] of fields) {
    if (!examples.has(field)) missing.set(id, `${id} (${field.message!.typeName}). Populate it in an RPC example or add it to fieldExamples.`);
  }

  const warnings: string[] = [];
  if (exceptions !== undefined && !isJsonObject(exceptions)) {
    throw new Error('openPayloadExceptions must be a JSON object keyed by qualified field name or RPC direction.');
  }
  for (const [id, reason] of Object.entries(exceptions ?? {})) {
    if (!exceptionTargets.has(id)) throw new Error(`openPayloadExceptions entry ${id} must name an open field or an open RPC direction in the selected API.`);
    if (typeof reason !== 'string' || !reason.trim()) throw new Error(`openPayloadExceptions entry ${id} needs a reason.`);
    if (missing.delete(id)) warnings.push(`Open payload example waived for ${id}. ${reason.trim()}`);
  }
  if (missing.size) {
    throw new Error(`Open payloads require concrete JSON examples.\n${Array.from(missing.values(), item => `- ${item}`).join('\n')}`);
  }
  return { examples, warnings };

  function inspect(type: DescMessage, values: (JsonValue | undefined)[], id: string, exampleKey: string) {
    if (openTypes.has(type.typeName)) {
      exceptionTargets.add(id);
      if (!values.some(value => showsPayload(type, value))) {
        missing.set(id, `${id} (${type.typeName}). Add ${exampleKey} to the method example.`);
      }
      return;
    }
    for (const value of values) visit(type, value);
  }

  function visit(type: DescMessage, value: JsonValue | undefined) {
    if (!isJsonObject(value) || wellKnownFormats.has(type.typeName)) return;
    for (const field of type.fields) {
      if (!field.message || !Object.hasOwn(value, field.jsonName)) continue;
      const fieldValue = value[field.jsonName]!;
      if (openTypes.has(field.message.typeName)) {
        if (!examples.has(field) && showsFieldValue(field, fieldValue)) examples.set(field, fieldValue);
      } else {
        for (const item of fieldItems(field, fieldValue)) visit(field.message, item);
      }
    }
  }
}

function normalizeFieldExample(field: DescField, value: JsonValue, registry: SchemaModel['registry']): JsonValue | undefined {
  const options = { registry };
  // Parse with the parent descriptor to validate map keys and presence, then
  // serialize only the field value so required siblings can be omitted.
  const parent = reflect(field.parent, fromJson(field.parent, { [field.jsonName]: value }, options));
  if (!parent.isSet(field)) return undefined;
  const parsed = parent.get(field);
  const encode = (item: unknown) => {
    if (!isReflectMessage(item)) throw new Error('Expected a message value.');
    return toJson(item.desc, item.message, options);
  };
  if (isReflectList(parsed)) return Array.from(parsed, encode);
  if (isReflectMap(parsed)) return Object.fromEntries(Array.from(parsed, ([key, item]) => [String(key), encode(item)]));
  return encode(parsed);
}

function fieldItems(field: DescField, value: JsonValue): JsonValue[] {
  if (field.fieldKind === 'list') return Array.isArray(value) ? value : [];
  if (field.fieldKind === 'map') return isJsonObject(value) ? Object.values(value) : [];
  return [value];
}

function showsFieldValue(field: DescField, value: JsonValue): boolean {
  return fieldItems(field, value).some(item => showsPayload(field.message!, item));
}

function showsPayload(type: DescMessage, value: JsonValue | undefined): boolean {
  if (isJsonObject(value)) return Object.keys(value).length > 0;
  if (Array.isArray(value)) return value.length > 0;
  return type.typeName === 'google.protobuf.Value' && value !== undefined;
}

function isJsonObject(value: JsonValue | undefined): value is { [key: string]: JsonValue } {
  return value !== undefined && value !== null && typeof value === 'object' && !Array.isArray(value);
}
