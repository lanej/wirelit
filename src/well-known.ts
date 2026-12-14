export const scalarTypeDocs = 'https://protobuf.dev/programming-guides/proto3/#scalar';

const wellKnownReference = 'https://protobuf.dev/reference/protobuf/google.protobuf/';

interface WellKnownFormat {
  label: string;
  href: string;
}

const format = (fragment: string, label: string): WellKnownFormat => ({
  label,
  href: wellKnownReference + '#' + fragment,
});

// These standard types have special ProtoJSON representations.
export const wellKnownFormats: ReadonlyMap<string, WellKnownFormat> = new Map(Object.entries({
  'google.protobuf.Any': format('any', 'Object with @type'),
  'google.protobuf.BoolValue': format('bool-value', 'Boolean'),
  'google.protobuf.BytesValue': format('bytes-value', 'Base64 string'),
  'google.protobuf.DoubleValue': format('double-value', 'Number'),
  'google.protobuf.Duration': format('duration', 'Duration string'),
  'google.protobuf.Empty': format('empty', 'Empty object'),
  'google.protobuf.FieldMask': format('field-mask', 'Comma-separated string'),
  'google.protobuf.FloatValue': format('float-value', 'Number'),
  'google.protobuf.Int32Value': format('int32-value', 'Number'),
  'google.protobuf.Int64Value': format('int64-value', 'Decimal string'),
  'google.protobuf.ListValue': format('list-value', 'JSON array'),
  'google.protobuf.NullValue': format('null-value', 'null'),
  'google.protobuf.StringValue': format('string-value', 'String'),
  'google.protobuf.Struct': format('struct', 'JSON object'),
  'google.protobuf.Timestamp': format('timestamp', 'RFC 3339 string'),
  'google.protobuf.UInt32Value': format('uint32-value', 'Number'),
  'google.protobuf.UInt64Value': format('uint64-value', 'Decimal string'),
  'google.protobuf.Value': format('value', 'Any JSON value'),
}));
