import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, readFile, writeFile, mkdir, readdir, symlink, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fromBinary, toBinary } from '@bufbuild/protobuf';
import { FileDescriptorSetSchema } from '@bufbuild/protobuf/wkt';
import { generate, readSchema, render, type GenerateOptions } from '../src/index.js';
import { markdown } from '../src/markdown.js';
import { fromMarkdown } from 'mdast-util-from-markdown';
import { mdxFromMarkdown } from 'mdast-util-mdx';
import { mdxjs } from 'micromark-extension-mdxjs';

const schema = await readFile(new URL('../examples/schema.binpb', import.meta.url));
const examples = JSON.parse(await readFile(new URL('../examples/examples.json', import.meta.url), 'utf8'));
const fieldExamples = JSON.parse(await readFile(new URL('../examples/field-examples.json', import.meta.url), 'utf8'));
const options = (out: string): GenerateOptions => ({ schema, out, examples, fieldExamples, mount: '/docs/reference/api/', baseUrl: 'https://api.example.com', typescript: { module: './gen/{file}_pb.js' } });
const temp = async (t: { after: (fn: () => Promise<void>) => void }) => {
  const dir = await mkdtemp(join(tmpdir(), 'wirelit-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
};
const shipment = 'types/shipping-v1-shipment.mdx';
const method = 'services/shipping-v1-shipmentservice/getshipment.mdx';

test('generates complete MDX for the complex contract and all four RPC shapes', async t => {
  const out = await temp(t);
  const result = await generate(options(out));
  assert.ok(result.written.length >= 22);
  const text = await readFile(join(out, shipment), 'utf8');
  assert.doesNotMatch(text, /Protobuf name|Protobuf type|Field number|\| Property/);
  const field = (name: string) => text.split(`\n### ${name}\n`)[1]!.split(/\n(?:### |---)/)[0]!.trim();
  assert.match(field('id'), /"JSON shipmentId"/);
  assert.match(field('weight_mg'), /"uint64"[\s\S]*"JSON weightMg · Decimal string"/);
  assert.match(field('created_at'), /href="https:\/\/protobuf\.dev\/reference\/protobuf\/google\.protobuf\/#timestamp"[^>]*>\{"Timestamp"\}<\/a>/);
  assert.match(field('created_at'), /"JSON createdAt · RFC 3339 string"/);
  assert.match(field('estimated_transit'), /href="https:\/\/protobuf\.dev\/reference\/protobuf\/google\.protobuf\/#duration"[^>]*>\{"Duration"\}<\/a>/);
  assert.match(field('estimated_transit'), /"JSON estimatedTransit · Duration string"/);
  assert.match(field('street_address'), /Only one field in `destination` can be set/);
  assert.match(field('carrier_quotes'), /href="[^"]+shipping-v1-currencyamount\/"[^>]*>\{"map<string, CurrencyAmount>"\}/);
  assert.match(field('events'), /href="[^"]+shipping-v1-shipmentevent\/"[^>]*>\{"ShipmentEvent\[\]"\}/);
  assert.match(field('delivery_address'), /href="[^"]+shipping-v1-postaladdress\/"[^>]*>\{"PostalAddress"\}/);
  assert.match(field('metadata'), /href="https:\/\/protobuf\.dev\/programming-guides\/proto3\/#scalar"[^>]*>\{"map<string, string>"\}/);
  assert.match(field('properties'), /href="https:\/\/protobuf\.dev\/reference\/protobuf\/google\.protobuf\/#struct"[^>]*>\{"JSON object"\}<\/a>/);
  assert.match(field('carrier_quotes'), /"JSON carrierQuotes"/);
  for (const name of ['events', 'properties']) assert.doesNotMatch(field(name), /wirelit-field-pill--json/);
  const request = await readFile(join(out, 'types/shipping-v1-getshipmentrequest.mdx'), 'utf8');
  assert.match(request, /"bool"[\s\S]*"JSON includeEvents"[\s\S]*An explicit default value counts as set\./);
  assert.match(text, /Deprecated/);
  assert.ok(result.written.includes('types/shipping-v1-shipment-insurance-coverage.mdx'));
  const unary = await readFile(join(out, method), 'utf8');
  assert.match(unary, /curl --fail-with-body/);
  assert.match(unary, /"weightMg": "450000"/);
  assert.match(unary, /\/docs\/reference\/api\/types\/shipping-v1-getshipmentrequest\//);
  assert.match(unary, /No side effects/);
  const contract = unary.split('## RPC contract')[1]!.split('## Connect endpoint')[0]!;
  assert.equal((contract.match(/GetShipmentRequest<\/a>/g) ?? []).length, 1);
  assert.equal((contract.match(/GetShipmentResponse<\/a>/g) ?? []).length, 1);
  assert.match(contract, /title="shipping.v1.GetShipmentRequest"/);
  assert.ok(!contract.includes('Request:'));
  for (const [name, shape] of [['watchshipment', 'Server streaming'], ['uploadevents', 'Client streaming'], ['syncevents', 'Bidirectional streaming']]) {
    const page = await readFile(join(out, `services/shipping-v1-shipmentservice/${name}.mdx`), 'utf8');
    assert.ok(page.includes(shape!));
    assert.ok(page.includes('application/connect+json'));
    assert.ok(!page.includes('curl --fail-with-body'));
    const signature = page.split('## RPC contract')[1]!.split('## Connect endpoint')[0]!;
    assert.equal(signature.split('<strong>returns</strong>')[0]!.includes('(<strong>stream</strong> <a'), name !== 'watchshipment');
    assert.equal(signature.includes('<strong>returns</strong> (<strong>stream</strong> <a'), name !== 'uploadevents');
  }
});

test('uses operation links and search to expose models without a type catalog', () => {
  const model = readSchema(schema);
  const { pages, warnings } = render(model, options('/unused'));
  const index = pages.get('index.mdx')!;
  assert.match(index, /\[ShipmentService\]\(\/docs\/reference\/api\/services\/shipping-v1-shipmentservice\/\) — Manage shipments/);
  assert.doesNotMatch(index, /Data types|Message and enum types|google\.protobuf\.Duration/);
  assert.equal(pages.has('data-types.mdx'), false);
  const modelPage = pages.get(shipment)!;
  assert.match(modelPage, /\nsidebar:\n  hidden: true\n/);
  assert.doesNotMatch(modelPage, /pagefind: false/);
  assert.match(modelPage, /\[API reference\]\(\/docs\/reference\/api\/\)/);
  assert.match(modelPage, /\[GetShipmentResponse\].*`shipment`/);
  assert.match(pages.get('services/shipping-v1-shipmentservice.mdx')!, /\[WatchShipment\].*Server streaming — Watch carrier events/);
  assert.match(pages.get(method)!, /## Examples\n\n[\s\S]*### Calling this method[\s\S]*### Request example[\s\S]*### Response example/);
  const sync = pages.get('services/shipping-v1-shipmentservice/syncevents.mdx')!;
  assert.doesNotMatch(sync, /## Examples|no idempotency guarantee/);
  assert.ok(warnings.some(warning => warning.endsWith('ShipmentService.SyncEvents.')));
  assert.match(pages.get('types/shipping-v1-shipmentevent.mdx')!, /\[ShipmentService.SyncEvents\].*Request and response/);
  const duration = pages.get('types/google-protobuf-duration.mdx')!;
  assert.match(duration, /\npagefind: false\nsidebar:\n  hidden: true\n/);
  assert.match(duration, /## JSON representation[\s\S]*\[Duration reference\]\(https:\/\/protobuf\.dev\/reference\/protobuf\/google\.protobuf\/#duration\)/);
  assert.match(duration, /## Used by[\s\S]*\[Shipment\].*`estimated_transit`/);
  const request = pages.get('types/shipping-v1-getshipmentrequest.mdx')!;
  assert.match(request, /href="https:\/\/protobuf\.dev\/reference\/protobuf\/google\.protobuf\/#field-mask"/);
  assert.match(request, /\[ShipmentService\.GetShipment\].*Request/);
});

test('generation is deterministic and preserves authored pages and unchanged timestamps', async t => {
  const out = await temp(t);
  await writeFile(join(out, 'guide.mdx'), 'Handwritten guide');
  await generate(options(out));
  const before = await stat(join(out, shipment));
  const repeat = await generate(options(out));
  assert.equal(repeat.written.length, 0);
  assert.equal(repeat.removed.length, 0);
  assert.equal((await stat(join(out, shipment))).mtimeMs, before.mtimeMs);
  assert.equal(await readFile(join(out, 'guide.mdx'), 'utf8'), 'Handwritten guide');
});

test('preflights authored-file conflicts before writing other generated pages', async t => {
  const out = await temp(t);
  await mkdir(join(out, 'types'), { recursive: true });
  await writeFile(join(out, shipment), 'Authored');
  await assert.rejects(generate(options(out)), /Refusing to overwrite authored file/);
  assert.deepEqual((await readdir(out)).sort(), ['types']);
  assert.equal(await readFile(join(out, shipment), 'utf8'), 'Authored');
});

test('refuses to discard edits to owned generated files', async t => {
  const out = await temp(t);
  await generate(options(out));
  await writeFile(join(out, shipment), 'User added context');
  await assert.rejects(generate(options(out)), /Generated file was edited/);
  assert.equal(await readFile(join(out, shipment), 'utf8'), 'User added context');
});

test('removes stale owned pages after a schema change, preserving authored files', async t => {
  const out = await temp(t);
  await generate(options(out));
  await writeFile(join(out, 'guide.mdx'), 'Keep this');
  const set = fromBinary(FileDescriptorSetSchema, schema);
  const file = set.file.find(f => f.package === 'shipping.v1' && f.service.length)!;
  file.service[0]!.method = file.service[0]!.method.filter(m => m.name !== 'SyncEvents');
  const result = await generate({ ...options(out), schema: toBinary(FileDescriptorSetSchema, set) });
  assert.ok(result.removed.includes('services/shipping-v1-shipmentservice/syncevents.mdx'));
  await assert.rejects(readFile(join(out, 'services/shipping-v1-shipmentservice/syncevents.mdx')), { code: 'ENOENT' });
  assert.equal(await readFile(join(out, 'guide.mdx'), 'utf8'), 'Keep this');
});

test('rejects invalid JSON examples and unknown method examples before generating files', async t => {
  const out = await temp(t);
  const invalid = { 'shipping.v1.ShipmentService.GetShipment': { request: { unknownField: true } } };
  await assert.rejects(generate({ ...options(out), examples: invalid }), /Invalid .* request/);
  await assert.rejects(generate({ ...options(out), examples: { missing: { request: {} } } }), /unknown method/);
  assert.deepEqual(await readdir(out), []);
});

test('requires a concrete example for each open field before writing documentation', async t => {
  const out = await temp(t);
  const id = 'shipping.v1.ShipmentService.GetShipment';
  const example = { request: {}, response: { shipment: { properties: {} } } };
  const incomplete = { ...options(out), examples: { ...examples, [id]: example } };
  await assert.rejects(generate(incomplete), /Open payloads require concrete JSON examples[\s\S]*shipping\.v1\.Shipment\.properties/);
  assert.deepEqual(await readdir(out), []);

  const field = 'shipping.v1.Shipment.properties';
  await assert.rejects(generate({ ...incomplete, fieldExamples: { ...fieldExamples, [field]: 'keep upright' } }), /Invalid field example/);
  const result = await generate({ ...incomplete, fieldExamples: { ...fieldExamples, [field]: { handling: 'keep upright' } } });
  assert.ok(result.written.includes(shipment));
  const page = await readFile(join(out, shipment), 'utf8');
  assert.match(page, /\*\*JSON example\*\*[\s\S]*"@type": "type\.googleapis\.com\/shipping\.v1\.CurrencyAmount"/);
  assert.match(page, /### properties[\s\S]*\*\*JSON example\*\*[\s\S]*"handling": "keep upright"/);
});

test('renders explicit open payload examples in canonical ProtoJSON', () => {
  const field = 'shipping.v1.Shipment.carrier_details';
  const example = { '@type': 'type.googleapis.com/shipping.v1.CurrencyAmount', minor_units: 1599 };
  const config = { ...options('/unused'), fieldExamples: { [field]: example } };
  const page = render(readSchema(schema), config).pages.get(shipment)!;
  assert.match(page, /"minorUnits": "1599"/);
  assert.doesNotMatch(page, /"minor_units"/);
});

test('waives only the named field and warns only when it uses the exception', () => {
  const config = options('/unused');
  const model = readSchema(schema);
  const field = 'shipping.v1.Shipment.properties';
  const reason = 'Carrier-specific keys are documented in each integration guide.';
  const openPayloadExceptions = { [field]: reason };
  const rendered = render(model, { ...config, examples: undefined, openPayloadExceptions });
  assert.ok(rendered.warnings.includes('Open payload example waived for ' + field + '. ' + reason));
  assert.throws(() => render(model, { ...config, examples: undefined, fieldExamples: undefined, openPayloadExceptions }), /Shipment\.carrier_details/);
  assert.throws(() => render(model, { ...config, openPayloadExceptions: { [field]: ' ' } }), /needs a reason/);
  assert.throws(() => render(model, { ...config, openPayloadExceptions: { 'shipping.v1.Shipment.*': reason } }), /must name an open field or an open RPC direction/);
  assert.ok(!render(model, { ...config, openPayloadExceptions }).warnings.some(warning => warning.includes(field)));
});

test('requires method examples in both directions of a stream with open payloads', () => {
  const set = fromBinary(FileDescriptorSetSchema, schema);
  const file = set.file.find(file => file.package === 'shipping.v1' && file.service.length)!;
  const method = file.service[0]!.method.find(method => method.name === 'SyncEvents')!;
  method.inputType = '.google.protobuf.ListValue';
  method.outputType = '.google.protobuf.Value';
  const model = readSchema(toBinary(FileDescriptorSetSchema, set));
  const id = 'shipping.v1.ShipmentService.SyncEvents';
  const config = options('/unused');
  assert.throws(() => render(model, config), /SyncEvents#request \(google\.protobuf\.ListValue\)[\s\S]*SyncEvents#response \(google\.protobuf\.Value\)/);
  assert.throws(() => render(model, { ...config, examples: { ...examples, [id]: { requests: [[]], responses: [null] } } }), /SyncEvents#request/);

  const responseId = id + '#response';
  const requestId = id + '#request';
  const responseException = { [responseId]: 'The response is supplied by a connected carrier.' };
  assert.throws(() => render(model, { ...config, openPayloadExceptions: responseException }), /SyncEvents#request/);
  const withExceptions = render(model, { ...config, openPayloadExceptions: { ...responseException, [requestId]: 'Requests are captured from the carrier feed.' } });
  assert.ok(withExceptions.warnings.some(warning => warning.includes(requestId)));
  assert.ok(withExceptions.warnings.some(warning => warning.includes(responseId)));

  const example = { requests: [[{ sequence: 42 }]], responses: [null] };
  const page = render(model, { ...config, examples: { ...examples, [id]: example } }).pages.get('services/shipping-v1-shipmentservice/syncevents.mdx')!;
  assert.match(page, /href="https:\/\/protobuf\.dev\/reference\/protobuf\/google\.protobuf\/#list-value"/);
  assert.match(page, /href="https:\/\/protobuf\.dev\/reference\/protobuf\/google\.protobuf\/#value"/);
  assert.match(page, /### Streamed request messages[\s\S]*"sequence": 42/);
  assert.match(page, /### Streamed messages[\s\S]*\nnull\n/);
});

test('uses ProtoJSON conversion for exact integers, bytes, timestamps, oneofs, and Any', () => {
  const model = readSchema(schema);
  const type = model.registry.getMessage('shipping.v1.Shipment')!;
  const invalid = { 'shipping.v1.ShipmentService.GetShipment': { request: {}, response: { shipment: { streetAddress: 'x', pickupPoint: 'y' } } } };
  assert.throws(() => render(model, { ...options('/unused'), examples: invalid }), /cannot set multiple oneof fields|oneof/i);
  const valid = { 'shipping.v1.ShipmentService.GetShipment': { request: {}, response: { shipment: {
    weightMg: '18446744073709551615', proofOfDelivery: 'YWJj', createdAt: '2026-01-01T00:00:00Z',
    properties: { handling: 'keep upright' },
    carrierDetails: { '@type': 'type.googleapis.com/shipping.v1.CurrencyAmount', currency: 'USD', minorUnits: '9007199254740993' },
  } } } };
  const page = render(model, { ...options('/unused'), examples: valid }).pages.get(method)!;
  assert.ok(page.includes('"18446744073709551615"'));
  assert.ok(page.includes('"9007199254740993"'));
  assert.ok(page.includes('"YWJj"'));
  assert.ok(type.fields.length > 10);
});

test('treats comments as Markdown text, preserving code and links without MDX execution', () => {
  const result = markdown('import fs from "node:fs";\n\nA {value} and <Widget />.\n\n`{safe}` and [guide](/guides/).\n\n```js\nconst x = { id: 1 };\n```');
  assert.ok(!result.startsWith('import '));
  const tree = fromMarkdown(result, { extensions: [mdxjs()], mdastExtensions: [mdxFromMarkdown()] });
  function inspect(node: { type: string; children?: unknown[] }) {
    assert.ok(!node.type.startsWith('mdx'), `Unexpected executable MDX node: ${node.type}`);
    for (const child of node.children ?? []) inspect(child as Parameters<typeof inspect>[0]);
  }
  inspect(tree);
  assert.match(result, /`\{safe\}`/);
  assert.match(result, /const x = \{ id: 1 \};/);
  assert.match(result, /\[guide\]\(\/guides\/\)/);
});

test('rejects symlink output and traversal in ownership manifests', async t => {
  const root = await temp(t);
  const real = join(root, 'real');
  await mkdir(real);
  const link = join(root, 'link');
  await symlink(real, link);
  await assert.rejects(generate(options(link)), /symbolic link/);
  await writeFile(join(real, '.wirelit-manifest.json'), JSON.stringify({ version: 1, files: { '../outside.mdx': '0'.repeat(64) } }));
  await assert.rejects(generate(options(real)), /escapes output directory/);
});

test('reports missing source information and refuses unknown service names', () => {
  const set = fromBinary(FileDescriptorSetSchema, schema);
  for (const file of set.file) file.sourceCodeInfo = undefined;
  assert.ok(readSchema(toBinary(FileDescriptorSetSchema, set)).warnings.length > 0);
  assert.throws(() => readSchema(schema, ['absent.Service']), /Service not found/);
});

test('omitting baseUrl documents path-only endpoints without client snippets', async t => {
  const out = await temp(t);
  const { baseUrl, typescript, ...rest } = options(out);
  await generate({ ...rest, transportNote: 'Reached only through a **loopback** forward with bearer authentication.' });
  const text = await readFile(join(out, method), 'utf8');
  assert.match(text, /POST \/shipping\.v1\.ShipmentService\/GetShipment/);
  assert.doesNotMatch(text, /curl|https:\/\/api\.example\.com|Calling this method/);
  assert.match(text, /Reached only through a \*\*loopback\*\* forward/);
  assert.match(text, /"weightMg": "450000"/);
  assert.match(await readFile(join(out, 'index.mdx'), 'utf8'), /Generator: `Wirelit/);
  assert.doesNotMatch(await readFile(join(out, 'index.mdx'), 'utf8'), /unspecified/);
  await assert.rejects(generate({ ...rest, out, typescript: { module: './gen/{file}_pb.js' } }), /require a baseUrl/);
});
