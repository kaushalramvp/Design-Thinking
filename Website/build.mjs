import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const root=path.dirname(fileURLToPath(import.meta.url));
const require=createRequire(import.meta.url);
const esbuild=require('esbuild');
await fs.mkdir(path.join(root,'dist','assets'),{recursive:true});
await esbuild.build({
 absWorkingDir:root,entryPoints:['app/main.tsx'],bundle:true,minify:true,format:'esm',platform:'browser',target:['es2022'],
 outfile:'dist/assets/app.js',jsx:'automatic',nodePaths:(process.env.NODE_PATH || '').split(path.delimiter).filter(Boolean),
 define:{'process.env.NODE_ENV':'"production"'},legalComments:'linked',logLevel:'info'
});
await fs.cp(path.join(root,'public'),path.join(root,'dist'),{recursive:true});
await fs.writeFile(path.join(root,'dist','index.html'),`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="description" content="AquaWatch: your water tank dashboard, running privately on this laptop."><title>AquaWatch | Local water tank monitor</title><link rel="icon" type="image/svg+xml" href="/favicon.svg"><link rel="stylesheet" href="/assets/app.css"></head><body><div id="root"></div><noscript>Enable JavaScript to use AquaWatch and connect your Arduino.</noscript><script type="module" src="/assets/app.js"></script></body></html>`);
console.log('Built the local dashboard. No hosted services are needed to start it.');
