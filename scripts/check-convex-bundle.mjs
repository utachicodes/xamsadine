// Bundles every Convex module the way `convex deploy` does, without needing a
// deployment. Modules in the default runtime may not import Node built-ins;
// neither type checking nor Vitest (which runs on Node) notices when they do.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'esbuild';

const files = readdirSync('convex', { recursive: true })
  .map(String)
  .filter((f) => /\.(ts|js)$/.test(f) && !/\.d\.ts$/.test(f) && !f.startsWith('_generated') && f !== 'schema.ts')
  .map((f) => join('convex', f));

const usesNode = (file) => /^\s*(\/\/.*\n|\/\*[\s\S]*?\*\/|\s)*["']use node["']/.test(readFileSync(file, 'utf8'));

const check = (entryPoints, platform) =>
  entryPoints.length &&
  build({
    entryPoints,
    platform,
    bundle: true,
    write: false,
    outdir: 'out',
    format: 'esm',
    conditions: ['convex', 'module'],
    logLevel: 'error',
  });

try {
  await check(files.filter((f) => !usesNode(f)), 'browser');
  await check(files.filter(usesNode), 'node');
  console.log(`Convex bundle check passed (${files.length} modules).`);
} catch {
  console.error('Convex bundle check failed: `convex deploy` would fail too.');
  process.exit(1);
}
