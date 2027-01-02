import { compile, SassString } from 'sass';
import { build } from 'esbuild';
import { writeFileSync, unlinkSync, readdirSync } from 'fs';
import { dirname, resolve } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { generatePaletteMaps } from './palette.js';
import postcss from 'postcss';
import discardDuplicates from 'postcss-discard-duplicates';
import mergeRules from 'postcss-merge-rules';
const processor = postcss([discardDuplicates(), mergeRules()]);
function optimizeCss(css) {
  return processor.process(css, { from: undefined }).css;
}
const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');
const codegenOut = resolve(__dirname, '.gen-liquidglass.mjs');
await build({
  entryPoints: [resolve(__dirname, 'liquidglass.ts')],
  outfile: codegenOut,
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node18',
});
let glass;
try {
  glass = await import(pathToFileURL(codegenOut).href);
} finally {
  unlinkSync(codegenOut);
}
const stylesDir = resolve(root, 'styles');
await generatePaletteMaps(root, stylesDir);
function compileCss(entry) {
  return compile(resolve(stylesDir, entry), {
    style: 'compressed',
    functions: {
      'liquid-glass-filter($id)': ([id]) => new SassString(glass.liquidGlassFilterUrl(id.assertString().text), { quotes: false }),
    },
  }).css;
}
function scanFeatureEntries(dir, prefix) {
  const files = readdirSync(resolve(stylesDir, dir)).sort().filter((f) => {
    if (!f.endsWith('.scss')) return false;
    if (f.startsWith('_')) return false;
    if (f === 'manager.scss') return false;
    return true;
  });
  return files.map((f) => {
    const name = f.slice(0, -5);
    const key = files.length === 1 ? prefix : `${prefix}-${name}`;
    return [key, `${dir}/${f}`];
  });
}
const featureEntries = [
  ...scanFeatureEntries('appearance', 'appearance'),
  ...scanFeatureEntries('extension', 'extension'),
  ...scanFeatureEntries('interface', 'interface'),
  ...scanFeatureEntries('texture', 'texture'),
];
const featureCss = {};
for (const [key, entry] of featureEntries) {
  featureCss[key] = compileCss(entry);
}
const baseCss = [
  compileCss('modules/_index.scss'),
  compileCss('palette/_index.scss'),
].join('');
const motionCss = compileCss('motion/_index.scss');
function chunkSource(baseCss, motionCss, featureCss) {
  return `export const baseCss: string = ${JSON.stringify(baseCss)};
export const motionCss: string = ${JSON.stringify(motionCss)};
export const featureCss: Record<string, string> = ${JSON.stringify(featureCss)};
`;
}
const chunksPath = resolve(root, 'src/modules/csschunks.ts');
writeFileSync(chunksPath, chunkSource(baseCss, motionCss, featureCss));
writeFileSync(resolve(root, 'index.css'), '');
console.log(`Build complete: ${Object.keys(featureCss).length} css chunks + base + motion`);
const tsEntry = resolve(root, 'src/index.ts');
const jsOut = resolve(root, 'index.js');
await build({
  entryPoints: [tsEntry],
  outfile: jsOut,
  loader: { '.svg': 'dataurl' },
  plugins: [{
    name: 'optimize-css',
    setup(build) {
      build.onLoad({ filter: /csschunks\.ts$/ }, ({ path }) => {
        if (path !== chunksPath) return;
        const features = Object.fromEntries(
          Object.entries(featureCss).map(([key, css]) => [key, optimizeCss(css)]),
        );
        return { contents: chunkSource(optimizeCss(baseCss), optimizeCss(motionCss), features), loader: 'ts' };
      });
    },
  }],
  bundle: true,
  format: 'cjs',
  platform: 'neutral',
  mainFields: ['module', 'main'],
  external: ['siyuan'],
  target: 'es2020',
  minify: true,
});
console.log('Build complete: index.js');
