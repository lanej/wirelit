import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, writeFile, mkdir, rm, copyFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const exec = promisify(execFile);
const dir = await mkdtemp(join(tmpdir(), 'wirelit-consumer-'));
const root = new URL('../', import.meta.url).pathname;
try {
  const { stdout } = await exec('npm', ['pack', '--json', '--pack-destination', dir], { cwd: root, maxBuffer: 4 * 1024 * 1024 });
  const [pack] = JSON.parse(stdout);
  await writeFile(join(dir, 'package.json'), JSON.stringify({ private: true, type: 'module' }));
  await exec('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund', '--prefer-offline', join(dir, pack.filename)], { cwd: dir, maxBuffer: 4 * 1024 * 1024 });
  await mkdir(join(dir, 'docs'), { recursive: true });
  await writeFile(join(dir, 'docs/guide.mdx'), 'Authored guide');
  const args = [join(dir, 'node_modules/@lanej/wirelit/dist/cli.js'), 'generate', '--schema', join(root, 'examples/schema.binpb'), '--out', join(dir, 'docs/reference/api'), '--mount', '/reference/api/', '--base-url', 'https://api.example.com'];
  await assert.rejects(exec(process.execPath, args, { cwd: dir }), error => {
    assert.equal(error.code, 1);
    assert.match(error.stderr, /Open payloads require concrete JSON examples[\s\S]*Shipment\.properties/);
    return true;
  });
  assert.deepEqual(await readFile(join(dir, 'docs/guide.mdx'), 'utf8'), 'Authored guide');
  const configDir = join(dir, 'config');
  await mkdir(configDir);
  await copyFile(join(root, 'examples/field-examples.json'), join(configDir, 'field-examples.json'));
  const exceptionConfig = join(configDir, 'wirelit.toml');
  await writeFile(exceptionConfig, [
    'fieldExamples = "field-examples.json"',
    '[openPayloadExceptions]',
    '"shipping.v1.Shipment.properties" = "See the carrier integration guide."',
  ].join('\n'));
  const excepted = await exec(process.execPath, [...args, '--config', exceptionConfig], { cwd: dir });
  assert.match(excepted.stderr, /warning: Open payload example waived for shipping\.v1\.Shipment\.properties\. See the carrier integration guide\./);

  const legacyConfig = join(configDir, 'wirelit.json');
  await writeFile(legacyConfig, JSON.stringify({
    fieldExamples: 'field-examples.json',
    openPayloadExceptions: { 'shipping.v1.Shipment.properties': 'See the carrier integration guide.' },
  }));
  const legacy = await exec(process.execPath, [...args, '--config', legacyConfig], { cwd: dir });
  assert.match(legacy.stdout, /0 written/);
  assert.equal(legacy.stderr, excepted.stderr);
  const withExamples = [...args, '--examples', join(root, 'examples/examples.json'), '--field-examples', join(root, 'examples/field-examples.json')];
  await exec(process.execPath, withExamples, { cwd: dir });
  const second = await exec(process.execPath, withExamples, { cwd: dir });
  assert.match(second.stdout, /0 written/);
  assert.equal(await readFile(join(dir, 'docs/guide.mdx'), 'utf8'), 'Authored guide');
  const generated = await readFile(join(dir, 'docs/reference/api/types/shipping-v1-shipment.mdx'), 'utf8');
  assert.match(generated, /wirelit-field-pill--json">\{"JSON shipmentId"\}/);
  assert.match(generated, /"handling": "keep upright"/);
  assert.ok(!generated.includes('@lanej/wirelit'));
  await exec(process.execPath, ['--input-type=module', '-e', "import { generate } from '@lanej/wirelit'; if(typeof generate !== 'function') throw Error('missing export')"], { cwd: dir });
  console.log('Packed package installs in a clean consumer, exports its API, and generates independent MDX.');
} finally { await rm(dir, { recursive: true, force: true }); }
