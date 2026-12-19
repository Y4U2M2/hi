// Bundles and runs scripts/verify-sim.ts under Node, handling the "@/..." path
// alias and the Vite-only import.meta.env global. Usage: node scripts/run-verify-sim.mjs
import { build } from 'esbuild';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const root = path.resolve(import.meta.dirname ?? '.', '..');
const outfile = path.join(root, 'node_modules', '.cache', 'verify-sim.mjs');

await build({
  entryPoints: [path.join(root, 'scripts', 'verify-sim.ts')],
  outfile,
  bundle: true,
  format: 'esm',
  platform: 'node',
  packages: 'external',
  alias: { '@': path.join(root, 'src') },
  define: { 'import.meta.env': JSON.stringify({ VITE_SUPABASE_URL: 'https://verify.local', VITE_SUPABASE_ANON_KEY: 'verify' }) },
  logLevel: 'warning',
});

await import(pathToFileURL(outfile).href);
