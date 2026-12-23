import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

// Exercise the exact SVGO instance Astro resolves, including the temporary
// security overrides for its selector engine. Remove with upstream upgrades.
const siteRequire = createRequire(new URL('../examples/site/package.json', import.meta.url));
const astroRequire = createRequire(siteRequire.resolve('astro/package.json'));
const { optimize } = astroRequire('svgo');
const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><style>.target { fill: #ff0000; } .target:hover { stroke: black }</style><path class="target" d="M0 0h10v10z" /></svg>';
const { data } = optimize(svg, { plugins: [{ name: 'inlineStyles', params: { onlyMatchedOnce: false, removeMatchedSelectors: true } }] });
assert.match(data, /style="fill:#ff0000"/);
assert.match(data, /\.target:hover\{stroke:black\}/);
console.log('SVGO selector matching and CSS serialization passed.');
