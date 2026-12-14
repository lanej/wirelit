import type { DescEnum, DescMessage, DescMethod } from '@bufbuild/protobuf';
import type { SchemaModel } from './schema.js';
import { wellKnownFormats } from './well-known.js';

type DataType = DescMessage | DescEnum;

interface TypeUsage {
  methods: Map<DescMethod, string>;
  fields: Map<DescMessage, string[]>;
}

export function indexTypeUsage(model: SchemaModel): Map<DataType, TypeUsage> {
  const usage = new Map<DataType, TypeUsage>();
  for (const type of model.types) usage.set(type, { methods: new Map(), fields: new Map() });

  for (const service of model.services) {
    for (const method of service.methods) {
      const sameType = method.input === method.output;
      usage.get(method.input)?.methods.set(method, sameType ? 'Request and response' : 'Request');
      if (!sameType) usage.get(method.output)?.methods.set(method, 'Response');
    }
  }

  for (const owner of model.types) {
    if (owner.kind !== 'message' || wellKnownFormats.has(owner.typeName)) continue;
    for (const field of owner.fields) {
      const type = field.message ?? field.enum;
      if (!type || type === owner) continue;
      const fields: Map<DescMessage, string[]> | undefined = usage.get(type)?.fields;
      if (!fields) continue;
      const names = fields.get(owner);
      if (names) names.push(field.name);
      else fields.set(owner, [field.name]);
    }
  }
  return usage;
}
