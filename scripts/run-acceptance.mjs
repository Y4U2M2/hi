// Acceptance test: app engine vs the Colab notebook's champion environment.
// Runs the app's own SimulationEngine on the default 5-building cluster,
// day seeds 0-5, 2-day episodes (192 steps), baseline mode (the old champion),
// and prints the ingredient rows to compare with the champion columns of the
// training output table. Pass a path to a marl_model.json to run the new
// model for the apples-to-apples comparison.
// Usage: node scripts/run-acceptance.mjs [path/to/marl_model.json]
import { build } from 'esbuild';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const root = path.resolve(import.meta.dirname ?? '.', '..');
const outfile = path.join(root, 'node_modules', '.cache', 'acceptance.mjs');

await build({
  entryPoints: [path.join(root, 'scripts', 'acceptance.ts')],
  outfile,
  bundle: true,
  format: 'esm',
  platform: 'node',
  packages: 'external',
  alias: { '@': path.join(root, 'src') },
  define: {
    'import.meta.env': JSON.stringify({
      VITE_SUPABASE_URL: 'https://verify.local',
      VITE_SUPABASE_ANON_KEY: 'verify',
    }),
  },
  logLevel: 'warning',
});

process.env.ACCEPTANCE_MODEL = process.argv[2] ?? '';
await import(pathToFileURL(outfile).href);
