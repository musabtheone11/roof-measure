import {build} from 'esbuild';
import {mkdir, rm} from 'node:fs/promises';

const outdir = new URL('../vendor/geo-ai/', import.meta.url);
await rm(outdir, {recursive:true, force:true}); await mkdir(outdir, {recursive:true});
await build({entryPoints: [new URL('../integrations/geo-ai-lab.js', import.meta.url).pathname], outdir: outdir.pathname,
  bundle:true, format:'esm', splitting:true, sourcemap:false, minify:true, target:['chrome120','firefox120','safari17'],
  entryNames:'[name]', chunkNames:'chunks/[name]-[hash]', assetNames:'assets/[name]-[hash]', loader:{'.wasm':'file'}});
console.log('Built lazy GIS / AI browser modules in vendor/geo-ai');
