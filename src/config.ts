import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'smol-toml';
import type { WirelitConfig } from './types.js';

export async function readConfig(path: string | URL): Promise<WirelitConfig> {
  const file = typeof path === 'string' ? path : fileURLToPath(path);
  const contents = await readFile(file, 'utf8');
  const toml = extname(file).toLowerCase() === '.toml';
  let config: unknown;
  try {
    config = toml ? parse(contents) : JSON.parse(contents);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`Invalid ${toml ? 'TOML' : 'JSON'} configuration in ${file}\n${detail}`);
  }
  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    throw new Error(`Expected a configuration table in ${file}`);
  }
  return config as WirelitConfig;
}
