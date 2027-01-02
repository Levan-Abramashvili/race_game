import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const output = mkdtempSync(path.join(tmpdir(), 'racer-analytics-'));
try {
  const compiled = spawnSync(process.execPath, [
    path.join(root, 'node_modules/typescript/bin/tsc'), '--ignoreConfig', '--strict',
    '--target', 'es2022', '--module', 'commonjs', '--skipLibCheck', '--outDir', output,
    'src/analytics.ts', 'src/game/RacerGame.ts',
  ], { cwd: root, stdio: 'inherit' });
  if (compiled.status !== 0) process.exitCode = compiled.status ?? 1;
  else {
    const checked = spawnSync(process.execPath, ['--test', 'tests/analytics.test.cjs'], {
      cwd: root, stdio: 'inherit', env: { ...process.env, ANALYTICS_TEST_BUILD: output },
    });
    process.exitCode = checked.status ?? 1;
  }
} finally { rmSync(output, { recursive: true, force: true }); }
