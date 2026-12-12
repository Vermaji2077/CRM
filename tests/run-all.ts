import { spawnSync } from 'child_process';
import fs from 'fs';
import path from 'path';

interface SuiteSpec {
  name: string;
  cmd: string[];
}

const SUITES: SuiteSpec[] = [
  { name: 'Unit Tests', cmd: ['tsx', '--test', 'tests/unit/unit.test.ts'] },
  { name: 'Regression & Multi-Tenant Tests', cmd: ['tsx', '--test', 'tests/regression/crm-regression.test.ts'] },
  { name: 'UI Component & Accessibility Tests', cmd: ['tsx', '--test', 'tests/ui/components.test.tsx'] },
  { name: 'API Contract & Integration Tests', cmd: ['tsx', '--test', 'tests/integration/api-contract.test.ts'] },
  { name: 'Security & RBAC Tests', cmd: ['tsx', '--test', 'tests/security/security.test.ts'] },
  { name: 'Performance & Concurrency Load Tests', cmd: ['tsx', '--test', 'tests/performance/load.test.ts'] },
  { name: 'Headless Chrome E2E Tests', cmd: ['tsx', 'tests/e2e/e2e-browser.ts'] },
];

const results: Array<{ name: string; status: 'PASS' | 'FAIL'; durationMs: number }> = [];

console.log('🧪 Running Complete Professional QA Test Suite...\n');

for (const suite of SUITES) {
  console.log(`\n▶ [${suite.name}]`);
  const start = performance.now();
  const proc = spawnSync(
    process.platform === 'win32' ? 'npx.cmd' : 'npx',
    suite.cmd,
    { stdio: 'inherit', shell: process.platform === 'win32' }
  );
  const durationMs = Math.round(performance.now() - start);
  const passed = proc.status === 0;
  results.push({ name: suite.name, status: passed ? 'PASS' : 'FAIL', durationMs });
}

const total = results.length;
const passedCount = results.filter((r) => r.status === 'PASS').length;
const logsDir = path.resolve(process.cwd(), 'logs');
fs.mkdirSync(logsDir, { recursive: true });

const reportMd = `# Full-Stack QA Test Report

- **Executed:** ${new Date().toISOString()}
- **Passed Suites:** ${passedCount}/${total}

| Test Discipline | Status | Duration |
| --- | --- | ---: |
${results.map((r) => `| ${r.name} | ${r.status} | ${(r.durationMs / 1000).toFixed(2)}s |`).join('\n')}
`;

fs.writeFileSync(path.join(logsDir, 'qa-test-report.md'), reportMd, 'utf8');

console.log('\n================ QA SUMMARY ================');
console.table(results.map((r) => ({ Suite: r.name, Status: r.status, 'Time (s)': (r.durationMs / 1000).toFixed(2) })));
console.log(`Saved QA summary report: logs/qa-test-report.md`);

if (passedCount < total) {
  process.exit(1);
}
