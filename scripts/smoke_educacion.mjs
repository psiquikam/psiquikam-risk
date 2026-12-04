#!/usr/bin/env node
/**
 * Empaqueta con esbuild y ejecuta scripts/smoke_educacion_entry.ts contra el
 * código real de frontend/src (sin red). Maneja el sufijo ?raw de Vite con un
 * plugin y escribe el paquete en el directorio temporal del sistema.
 *
 * Uso: node scripts/smoke_educacion.mjs  (requiere frontend/node_modules)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', 'frontend');
const require = createRequire(path.join(root, 'package.json'));
const esbuild = require('esbuild');

const entry = path.join(here, 'smoke_educacion_entry.ts');
const outfile = path.join(os.tmpdir(), `psiquikam-smoke-educacion-${process.pid}.mjs`);

const rawPlugin = {
  name: 'vite-raw',
  setup(build) {
    build.onResolve({ filter: /\?raw$/ }, (args) => ({
      path: path.resolve(args.resolveDir, args.path.replace(/\?raw$/, '')),
      namespace: 'raw-loader',
    }));
    build.onLoad({ filter: /.*/, namespace: 'raw-loader' }, (args) => ({
      contents: `export default ${JSON.stringify(fs.readFileSync(args.path, 'utf8'))};`,
      loader: 'js',
    }));
  },
};

try {
  await esbuild.build({
    entryPoints: [entry],
    bundle: true,
    format: 'esm',
    platform: 'node',
    outfile,
    logLevel: 'silent',
    plugins: [rawPlugin],
    tsconfig: path.join(root, 'tsconfig.json'),
  });
  await import(outfile);
} finally {
  fs.rmSync(outfile, { force: true });
}
