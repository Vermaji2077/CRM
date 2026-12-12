import http from 'http';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn, ChildProcess } from 'child_process';
import assert from 'node:assert/strict';

process.env.NODE_ENV = 'test';
process.env.SERVE_DIST = 'true';

function findChromeBinary(): string | null {
  if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) {
    return process.env.CHROME_PATH;
  }

  const byPlatform: Record<string, string[]> = {
    win32: [
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
      'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    ],
    darwin: [
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
    ],
    linux: [
      '/usr/bin/google-chrome',
      '/usr/bin/google-chrome-stable',
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
      '/usr/bin/microsoft-edge',
    ],
  };

  const candidates = byPlatform[process.platform] || byPlatform.linux;
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

class CdpSession {
  private ws: WebSocket;
  private seq = 1;
  private pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();
  private exceptions: string[] = [];

  constructor(wsUrl: string) {
    this.ws = new WebSocket(wsUrl);
  }

  async connect(): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('CDP WebSocket timeout')), 8000);
      this.ws.addEventListener('open', () => {
        clearTimeout(timer);
        resolve();
      });
      this.ws.addEventListener('error', (err) => {
        clearTimeout(timer);
        reject(new Error(`CDP WebSocket error: ${String(err)}`));
      });
    });

    this.ws.addEventListener('message', (event) => {
      const msg = JSON.parse(String(event.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id)!;
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || 'CDP error'));
        else resolve(msg.result);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        const desc = msg.params?.exceptionDetails?.exception?.description || 'Uncaught exception';
        this.exceptions.push(desc);
      }
    });
  }

  send(method: string, params: Record<string, any> = {}): Promise<any> {
    const id = this.seq++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async evalJs<T = any>(expression: string): Promise<T> {
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res?.exceptionDetails) {
      throw new Error(res.exceptionDetails.text || 'Runtime evaluation error');
    }
    return res?.result?.value as T;
  }

  getExceptions(): string[] {
    return this.exceptions;
  }

  close() {
    try {
      this.ws.close();
    } catch {}
  }
}

async function waitForCondition(
  fn: () => Promise<boolean>,
  timeoutMs = 10000,
  label = 'condition'
): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await fn()) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`Timed out waiting for ${label} after ${timeoutMs}ms`);
}

class LoginPageObject {
  constructor(private cdp: CdpSession) {}

  async verifyLoaded(): Promise<void> {
    await waitForCondition(
      () => this.cdp.evalJs<boolean>(`Boolean(document.querySelector('form'))`),
      8000,
      'Login form'
    );
    // Verify demo credentials / pre-filled passwords are NOT present in production login page
    const hasPrefilledOrQuickDemo = await this.cdp.evalJs<boolean>(`(() => {
      const emailEl = document.getElementById('login-email-input');
      const passEl = document.getElementById('login-password-input');
      const quickBtn = document.getElementById('quick-login-superadmin');
      return Boolean((emailEl && emailEl.value) || (passEl && passEl.value) || quickBtn);
    })()`);
    assert.equal(hasPrefilledOrQuickDemo, false, 'Login page must not have pre-filled credentials or 1-click demo buttons');
  }

  async signInWithCredentials(email: string, password: string): Promise<void> {
    const submitted = await this.cdp.evalJs<boolean>(`(() => {
      const adminTab = document.getElementById('login-tab-admin');
      if (adminTab) adminTab.click();

      const setNativeValue = (el, val) => {
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        setter.call(el, val);
        el.dispatchEvent(new Event('input', { bubbles: true }));
      };

      const emailEl = document.getElementById('login-email-input');
      const passEl = document.getElementById('login-password-input');
      const submitBtn = document.getElementById('login-submit-btn');
      if (!emailEl || !passEl || !submitBtn) return false;
      setNativeValue(emailEl, ${JSON.stringify(email)});
      setNativeValue(passEl, ${JSON.stringify(password)});
      submitBtn.click();
      return true;
    })()`);
    assert.equal(submitted, true, 'Login inputs and submit button should exist');
  }
}

class AppShellPageObject {
  constructor(private cdp: CdpSession) {}

  async waitForAuthenticatedShell(): Promise<void> {
    await waitForCondition(
      () =>
        this.cdp.evalJs<boolean>(
          `window.location.pathname.includes('/dashboard') && Boolean(document.getElementById('app-sidebar'))`
        ),
      10000,
      'Authenticated Dashboard shell'
    );
  }

  async navigateSidebar(pathSuffix: string): Promise<void> {
    const ok = await this.cdp.evalJs<boolean>(`(() => {
      const link = document.querySelector('#app-sidebar a[href="${pathSuffix}"]');
      if (!link) return false;
      link.click();
      return true;
    })()`);
    assert.equal(ok, true, `Sidebar link ${pathSuffix} should exist`);
    await waitForCondition(
      () =>
        this.cdp.evalJs<boolean>(
          `window.location.pathname === '${pathSuffix}' && Boolean(document.querySelector('#main-content h1, #main-content h2'))`
        ),
      8000,
      `Route ${pathSuffix}`
    );
    const hasBoundaryError = await this.cdp.evalJs<boolean>(
      `document.body.innerText.includes('Something went wrong')`
    );
    assert.equal(hasBoundaryError, false, `ErrorBoundary must not trigger on ${pathSuffix}`);
  }

  async verifySkipToContentLink(): Promise<boolean> {
    return this.cdp.evalJs<boolean>(
      `Boolean(document.querySelector('a[href="#main-content"]') && document.getElementById('main-content'))`
    );
  }

  async verifyMobileDrawer(): Promise<boolean> {
    await this.cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });
    const opened = await this.cdp.evalJs<boolean>(`(() => {
      const btn = document.querySelector('button[aria-label*="navigation menu"]');
      if (!btn) return false;
      btn.click();
      return document.getElementById('app-sidebar')?.className.includes('translate-x-0') ?? false;
    })()`);
    await this.cdp.send('Emulation.clearDeviceMetricsOverride');
    return opened;
  }
}

async function runE2eTests() {
  const chromePath = findChromeBinary();
  if (!chromePath) {
    throw new Error('No Chromium/Chrome/Edge browser executable found for E2E suite.');
  }

  const distIndex = path.resolve(process.cwd(), 'dist/index.html');
  if (!fs.existsSync(distIndex)) {
    throw new Error('dist/index.html missing — run npm run build:prod before E2E tests.');
  }

  const { default: app } = await import('../../server/index');
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${port}`;

  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-e2e-chrome-'));
  let chromeProc: ChildProcess | null = null;
  let cdp: CdpSession | null = null;

  try {
    chromeProc = spawn(
      chromePath,
      [
        '--headless=new',
        '--disable-gpu',
        '--no-first-run',
        '--no-default-browser-check',
        '--remote-debugging-port=0',
        `--user-data-dir=${userDataDir}`,
        baseUrl,
      ],
      { stdio: ['ignore', 'ignore', 'pipe'] }
    );

    const activePortFile = path.join(userDataDir, 'DevToolsActivePort');
    const wsBrowserUrl = await new Promise<string>((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          clearInterval(poller);
          reject(new Error('Chrome DevTools port did not start in time'));
        }
      }, 10000);

      const finish = (url: string) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        clearInterval(poller);
        resolve(url);
      };

      const poller = setInterval(() => {
        try {
          if (fs.existsSync(activePortFile)) {
            const lines = fs.readFileSync(activePortFile, 'utf8').trim().split(/\r?\n/);
            if (lines.length >= 2 && lines[0]) {
              finish(`ws://127.0.0.1:${lines[0].trim()}${lines[1].trim()}`);
            }
          }
        } catch {}
      }, 100);

      let stderrBuf = '';
      chromeProc!.stderr?.on('data', (chunk) => {
        stderrBuf += chunk.toString();
        const match = stderrBuf.match(/DevTools listening on (ws:\/\/[^\s]+)/);
        if (match) finish(match[1]);
      });

      chromeProc!.on('exit', (code) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          clearInterval(poller);
          reject(new Error(`Chrome exited prematurely with code ${code}: ${stderrBuf.slice(0, 200)}`));
        }
      });
    });

    const parsed = new URL(wsBrowserUrl);
    const listRes = await fetch(`http://${parsed.host}/json/list`);
    const targets: any[] = await listRes.json();
    const pageTarget = targets.find((t) => t.type === 'page') || targets[0];
    if (!pageTarget?.webSocketDebuggerUrl) {
      throw new Error('Could not find Chrome page target for CDP');
    }

    cdp = new CdpSession(pageTarget.webSocketDebuggerUrl);
    await cdp.connect();
    await cdp.send('Runtime.enable');
    await cdp.send('Page.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 800,
      deviceScaleFactor: 1,
      mobile: false,
    });

    // 1. Login E2E
    const loginPage = new LoginPageObject(cdp);
    await loginPage.verifyLoaded();
    await loginPage.signInWithCredentials('admin@inboxinfotech.com', 'admin@inbox2025');

    // 2. Shell & Accessibility E2E
    const shell = new AppShellPageObject(cdp);
    await shell.waitForAuthenticatedShell();
    assert.equal(await shell.verifySkipToContentLink(), true, 'Skip-to-content link must exist');

    // Seed 25 offline leads into localStorage and reload so mockDb hydrates >1 page (pageSize=10)
    await cdp.evalJs<void>(`(() => {
      const now = new Date().toISOString();
      const leads = Array.from({ length: 25 }, (_, i) => ({
        id: 'e2e_lead_' + (i + 1),
        organizationId: 'org_inbox_01',
        name: 'E2E Lead ' + (i + 1),
        companyName: 'Test Corp ' + (i + 1),
        email: 'lead' + (i + 1) + '@example.com',
        phone: '+91 98000 000' + String(i + 1).padStart(2, '0'),
        source: 'Website',
        status: 'Qualified',
        leadScore: 80 - (i % 30),
        ownerId: 'usr_1',
        ownerName: 'Super Admin',
        estimatedValue: 500000,
        title: 'VP Sales',
        createdAt: now,
        updatedAt: now,
      }));
      localStorage.setItem('inbox_crm_local_state_v2', JSON.stringify({ leads, activeOrganizationId: 'org_inbox_01' }));
    })()`);
    await cdp.send('Page.reload', {});
    await shell.waitForAuthenticatedShell();

    // 3. Multi-route navigation across all core CRM workflows
    for (const route of ['/leads', '/deals', '/contacts', '/companies', '/tasks', '/reports', '/settings']) {
      await shell.navigateSidebar(route);
      await waitForCondition(
        () =>
          cdp!.evalJs<boolean>(
            `Boolean(document.getElementById('btn-floating-ai-chatbot')) && !document.querySelector('#app-sidebar a[href="/ai-assistant"]')`
          ),
        5000,
        `Floating AI Chatbot launcher present and sidebar AI link removed on ${route}`
      );
      if (route === '/leads') {
        await waitForCondition(
          () => cdp!.evalJs<boolean>(`Boolean(document.getElementById('btn-recalculate-all-leads'))`),
          8000,
          'Admin Recalculate AI Scores button on /leads'
        );
        await waitForCondition(
          () => cdp!.evalJs<boolean>(`Boolean(document.getElementById('leads-select-all-checkbox'))`),
          8000,
          'Leads Select All checkbox'
        );
        await cdp!.evalJs<void>(`document.getElementById('leads-select-all-checkbox')?.click()`);
        await waitForCondition(
          () =>
            cdp!.evalJs<boolean>(`(() => {
              const label = document.getElementById('leads-selected-count')?.textContent || '';
              const selectedMatch = label.match(/\\d+/);
              const rows = document.querySelectorAll('#main-content tbody tr').length;
              return Boolean(selectedMatch && rows === 10 && Number(selectedMatch[0]) === 25);
            })()`),
          8000,
          'Cross-page Select All selecting all 25 leads while page shows 10 rows'
        );
        // Uncheck Select All to leave table clean
        await cdp!.evalJs<void>(`document.getElementById('leads-select-all-checkbox')?.click()`);
      }
    }

    // 4. Mobile responsive drawer E2E
    assert.equal(await shell.verifyMobileDrawer(), true, 'Mobile hamburger drawer should open on 390px viewport');

    // 5. Assert zero uncaught runtime exceptions
    assert.deepEqual(cdp.getExceptions(), [], 'Expected zero uncaught runtime JS exceptions');

    console.log('✅ Headless Chrome E2E suite passed all Page Object, Multi-Route, Mobile & Accessibility assertions!');
  } finally {
    cdp?.close();
    try {
      chromeProc?.kill('SIGKILL');
    } catch {}
    await new Promise<void>((resolve) => server.close(() => resolve()));
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {}
  }
}

runE2eTests().catch((err) => {
  console.error('❌ E2E Suite Failed:', err);
  process.exit(1);
});
