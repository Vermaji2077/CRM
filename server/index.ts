import express from 'express';
import cors from 'cors';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { config } from './config';
import { connectDatabase, isDbConnected, closeDatabase } from './db/connection';
import { seedDatabase } from './db/seed';

import authRoutes, { warmAuthCache } from './routes/auth';
import { warmWorkspaceReadCaches } from './utils/cacheWarmer';
import leadsRoutes from './routes/leads';
import dealsRoutes from './routes/deals';
import contactsRoutes from './routes/contacts';
import companiesRoutes from './routes/companies';
import tasksRoutes from './routes/tasks';
import activitiesRoutes from './routes/activities';
import reportsRoutes from './routes/reports';
import aiRoutes from './routes/ai';
import settingsRoutes from './routes/settings';
import notificationsRoutes from './routes/notifications';
import ticketsRoutes from './routes/tickets';
import marketingRoutes from './routes/marketing';
import enterpriseRoutes from './routes/enterprise';
import { authenticateToken, requireRole } from './middleware/auth';
import { gzipCompression } from './middleware/compression';
import { verifyCsrfOrigin } from './utils/sessionSecurity';
import {
  apiLatencyTracker,
  apiResponseCache,
  flushLatencyFiles,
  getLatencySnapshot,
  LATENCY_TARGET_MS,
} from './middleware/latencyLogger';

const __dirname =
  typeof import.meta?.url === 'string'
    ? path.dirname(fileURLToPath(import.meta.url))
    : path.resolve(process.cwd(), 'server');
const distDir = path.resolve(__dirname, '../dist');
const distIndexPath = path.join(distDir, 'index.html');
const isServerlessRuntime = Boolean(process.env.VERCEL || process.env.VERCEL_ENV);

const app = express();

app.set('trust proxy', 1);
app.disable('x-powered-by');

// Security headers
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (config.isProd) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
  }
  next();
});

// Global Middleware
app.use(
  cors((req, callback) => {
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
    if (!origin) {
      callback(null, { origin: true, credentials: true });
      return;
    }

    const isLocalOrLan =
      /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\]|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|[a-z0-9-]+\.local)(:\d+)?$/i.test(
        origin
      );

    // Allow strictly same-origin browser requests (e.g. POST /api/auth/login on Vercel/custom domains)
    let isSameOrigin = false;
    try {
      const originHost = new URL(origin).host.toLowerCase();
      const forwardedHost =
        typeof req.headers['x-forwarded-host'] === 'string'
          ? req.headers['x-forwarded-host'].split(',')[0].trim().toLowerCase()
          : '';
      const requestHost = typeof req.headers.host === 'string' ? req.headers.host.trim().toLowerCase() : '';
      isSameOrigin = Boolean(
        originHost && ((forwardedHost && originHost === forwardedHost) || (requestHost && originHost === requestHost))
      );
    } catch {
      isSameOrigin = false;
    }

    if (isSameOrigin || (!config.isProd && isLocalOrLan) || config.allowedOrigins.includes(origin)) {
      callback(null, { origin: true, credentials: true });
    } else {
      const corsErr: any = new Error(`Origin ${origin} not allowed by CORS`);
      corsErr.status = 403;
      callback(corsErr, { origin: false });
    }
  })
);
app.use(gzipCompression());
app.use(express.json({ limit: '8mb' }));
app.use(express.urlencoded({ extended: true, limit: '8mb' }));
app.use('/api', verifyCsrfOrigin);

// Request Logging & Sub-300ms Performance Layer
app.use('/api', apiLatencyTracker, apiResponseCache);

app.use((req, res, next) => {
  if (config.nodeEnv !== 'test') {
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.url}`);
  }
  next();
});

// Lazy singleton DB initialization for serverless runtimes (e.g. Vercel)
let dbReadyPromise: Promise<boolean> | null = null;
let lastDbConnectFailureAt = 0;

export async function ensureDatabaseReady(): Promise<boolean> {
  if (isDbConnected()) return true;
  if (Date.now() - lastDbConnectFailureAt < 5000 && !dbReadyPromise) {
    return false;
  }
  if (!dbReadyPromise) {
    dbReadyPromise = (async () => {
      const connected = await connectDatabase();
      if (connected) {
        lastDbConnectFailureAt = 0;
        if (!isServerlessRuntime && process.env.AUTO_SEED_DEMO === 'true') {
          await seedDatabase(false);
        }
        await warmAuthCache();
        if (!isServerlessRuntime) {
          void warmWorkspaceReadCaches('org_inbox_01');
        }
      } else {
        lastDbConnectFailureAt = Date.now();
      }
      return connected;
    })().finally(() => {
      if (!isDbConnected()) {
        dbReadyPromise = null;
      }
    });
  }
  return dbReadyPromise;
}

if (isServerlessRuntime && config.nodeEnv !== 'test') {
  app.use('/api', async (_req, _res, next) => {
    await ensureDatabaseReady();
    next();
  });
}

// Fast-fail middleware for PostgreSQL-backed CRM routes when DB is offline
const requireDatabase: express.RequestHandler = (req, res, next) => {
  if (!isDbConnected()) {
    res.status(503).json({
      success: false,
      message: 'Database disconnected. Serving via resilient local store.',
    });
    return;
  }
  next();
};

// System Health & Latency Telemetry Endpoints
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    environment: config.nodeEnv,
    service: 'Inbox Sales CRM API Server',
    database: isDbConnected() ? 'PostgreSQL Connected' : 'Fallback Local JSON Store',
    targetLatencyMs: LATENCY_TARGET_MS,
    uptimeSeconds: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/health/latency', authenticateToken, requireRole('Super Admin', 'Admin'), (_req, res) => {
  res.json({
    success: true,
    data: getLatencySnapshot(),
  });
});

// Mount CRM API Routes (authenticate before checking database state so unauthenticated callers always get 401)
app.use('/api/auth', authRoutes);
app.use('/api/leads', authenticateToken, requireDatabase, leadsRoutes);
app.use('/api/deals', authenticateToken, requireDatabase, dealsRoutes);
app.use('/api/contacts', authenticateToken, requireDatabase, contactsRoutes);
app.use('/api/companies', authenticateToken, requireDatabase, companiesRoutes);
app.use('/api/tasks', authenticateToken, requireDatabase, tasksRoutes);
app.use('/api/activities', authenticateToken, requireDatabase, activitiesRoutes);
app.use('/api/reports', authenticateToken, requireDatabase, reportsRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/notifications', notificationsRoutes);
app.use('/api/tickets', ticketsRoutes);
app.use('/api/marketing', marketingRoutes);
app.use('/api/enterprise', enterpriseRoutes);

// Admin Database Re-seed Endpoint (opt-in only via ENABLE_DEMO_SEED=true)
app.post(
  '/api/admin/seed',
  authenticateToken,
  requireRole('Super Admin', 'Admin'),
  async (req, res) => {
    try {
      if (process.env.ENABLE_DEMO_SEED !== 'true') {
        res.status(403).json({
          success: false,
          message: 'Database demo seeding is disabled in live deployments.',
        });
        return;
      }
      await seedDatabase(true);
      res.json({
        success: true,
        message: 'Database successfully seeded.',
      });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }
);

// Fallback 404 for unknown API routes
app.use('/api/*', (req, res) => {
  res.status(404).json({
    success: false,
    message: `API route not found: ${req.method} ${req.originalUrl}`,
  });
});

  // Serve built frontend in non-serverless production (or E2E test harness) when dist/ exists
  if (!isServerlessRuntime && (config.isProd || process.env.SERVE_DIST === 'true') && fs.existsSync(distIndexPath)) {
    const assetsDir = path.join(distDir, 'assets');
    if (fs.existsSync(assetsDir)) {
      app.use(
        '/assets',
        express.static(assetsDir, {
          maxAge: '1y',
          immutable: true,
          index: false,
        })
      );
    }

    app.use(
      express.static(distDir, {
        maxAge: '7d',
        index: false,
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );

    app.get('*', (req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(distIndexPath);
    });
  }

  // Global Error Handler
  app.use((err: any, req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const status = typeof err?.status === 'number' ? err.status : 500;
    console.error('Unhandled server error:', err);
    res.status(status).json({
      success: false,
      message:
        config.isProd && status >= 500
          ? 'Internal server error'
          : err?.message || 'Internal server error',
    });
  });

  // Start Server & Connect PostgreSQL
  async function startServer() {
    if (config.nodeEnv !== 'test') {
      const host = process.env.HOST || '0.0.0.0';
      const server = app.listen(config.port, host, async () => {
        console.log(`\n======================================================`);
        console.log(`🚀 Inbox Sales CRM Server running on http://localhost:${config.port} (${config.nodeEnv})`);
        const nets = os.networkInterfaces();
        for (const iface of Object.values(nets)) {
          for (const info of iface || []) {
            if (info.family === 'IPv4' && !info.internal) {
              console.log(`🌐 Network Access: http://${info.address}:${config.port}`);
            }
          }
        }

        const connected = await connectDatabase();
        if (connected) {
          if (process.env.AUTO_SEED_DEMO === 'true') {
            await seedDatabase(false);
          }
          await warmAuthCache();
          void warmWorkspaceReadCaches('org_inbox_01');
        }

        console.log(`🔷 Database Status: ${connected ? 'Prisma + PostgreSQL Connected' : 'Local Fallback'}`);
        console.log(`🛡️ Validation: Zod Strict Schemas + Prisma Constraints`);
        if (config.isProd && fs.existsSync(distIndexPath)) {
          console.log(`📦 Frontend Static Bundle: Serving /dist`);
        }
        console.log(`======================================================\n`);
      });

      server.on('error', (err: any) => {
        if (err.code === 'EADDRINUSE') {
          console.error(`\n❌ Port ${config.port} is already in use. Stop the existing server or set a different PORT in .env.\n`);
          process.exit(1);
        }
        throw err;
      });

      const shutdown = async (signal: string) => {
        console.log(`\n🛑 Received ${signal}. Shutting down gracefully...`);
        await flushLatencyFiles();
        server.close(async () => {
          await closeDatabase();
          process.exit(0);
        });
      };

      process.on('SIGINT', () => shutdown('SIGINT'));
      process.on('SIGTERM', () => shutdown('SIGTERM'));
    }
  }

    if (config.nodeEnv !== 'test' && !isServerlessRuntime) {
      startServer();
    }

    export default app;
