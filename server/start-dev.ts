import { spawn, ChildProcess } from 'child_process';
import path from 'path';

console.log('🚀 Starting Inbox Sales CRM full-stack environment (Backend API + Frontend)...\n');

const apiPort = process.env.PORT || '5000';
const tsxCli = path.resolve(process.cwd(), 'node_modules/tsx/dist/cli.mjs');
const viteCli = path.resolve(process.cwd(), 'node_modules/vite/bin/vite.js');

let serverProcess: ChildProcess | null = null;
let clientProcess: ChildProcess | null = null;
let exiting = false;

async function isBackendHealthy(): Promise<boolean> {
  try {
    const res = await fetch(`http://127.0.0.1:${apiPort}/api/health`);
    return res.ok;
  } catch {
    return false;
  }
}

async function waitForBackendReady(timeoutMs = 15000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs && !exiting) {
    if (await isBackendHealthy()) return;
    await new Promise((r) => setTimeout(r, 150));
  }
}

function startClient() {
  if (exiting || clientProcess) return;
  console.log('🌐 Launching Vite frontend dev server...');
  clientProcess = spawn(process.execPath, [viteCli, '--host=0.0.0.0'], {
    stdio: ['ignore', 'inherit', 'inherit'],
  });

  clientProcess.on('error', (err) => {
    console.error('Failed to launch Vite client:', err);
  });

  clientProcess.on('exit', (code) => {
    if (!exiting && code && code !== 0) {
      handleExit();
    }
  });
}

async function main() {
  const alreadyUp = await isBackendHealthy();

  if (alreadyUp) {
    console.log(`ℹ️  Backend API already running on http://localhost:${apiPort} — attaching Vite client...\n`);
    startClient();
    return;
  }

  serverProcess = spawn(
    process.execPath,
    [tsxCli, 'watch', '--exclude', 'logs/**', '--exclude', 'server/data/**', 'server/index.ts'],
    {
      stdio: ['ignore', 'inherit', 'inherit'],
    }
  );

  serverProcess.on('error', (err) => {
    console.error('Failed to launch backend server:', err);
  });

  await waitForBackendReady();
  startClient();
}

function handleExit() {
  if (exiting) return;
  exiting = true;
  try {
    serverProcess?.kill('SIGINT');
  } catch {}
  try {
    clientProcess?.kill('SIGINT');
  } catch {}
  process.exit(0);
}

process.on('SIGINT', handleExit);
process.on('SIGTERM', handleExit);

main();
