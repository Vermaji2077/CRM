import { Request, Response, NextFunction } from 'express';

interface RateBucket {
  timestamps: number[];
}

interface LoginRateLimitOptions {
  windowMs?: number;
  maxAttemptsPerAccount?: number;
  maxAttemptsPerIp?: number;
}

/**
 * In-memory sliding-window rate limiter for POST /api/auth/login.
 * - Throttles brute-force credential failures per (IP + email) and per IP.
 * - Valid 2xx logins do not penalize the IP bucket and reset the per-(IP + email) bucket,
 *   preventing false 429s during legitimate high-concurrency traffic / load tests.
 */
export function createLoginRateLimiter(options: LoginRateLimitOptions = {}) {
  const windowMs = options.windowMs ?? 5 * 60_000; // 5 minutes
  const maxAttemptsPerAccount = options.maxAttemptsPerAccount ?? 5;
  const maxAttemptsPerIp = options.maxAttemptsPerIp ?? 25;

  const accountBuckets = new Map<string, RateBucket>();
  const ipBuckets = new Map<string, RateBucket>();

  function pruneAndCount(bucket: RateBucket | undefined, now: number): number[] {
    if (!bucket) return [];
    const cutoff = now - windowMs;
    const valid = bucket.timestamps.filter((ts) => ts > cutoff);
    bucket.timestamps = valid;
    return valid;
  }

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    const clientIp =
      (typeof req.ip === 'string' && req.ip) ||
      req.socket?.remoteAddress ||
      'unknown';
    const rawEmail =
      typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const accountKey = rawEmail ? `${clientIp}:${rawEmail}` : `${clientIp}:anon`;

    const ipTimes = pruneAndCount(ipBuckets.get(clientIp), now);
    const accountTimes = pruneAndCount(accountBuckets.get(accountKey), now);

    // Check IP global cap first, then per-(IP + email) cap
    const ipExceeded = ipTimes.length >= maxAttemptsPerIp;
    const accountExceeded = accountTimes.length >= maxAttemptsPerAccount;

    if (ipExceeded || accountExceeded) {
      const blockingList = ipExceeded ? ipTimes : accountTimes;
      const oldestTs = blockingList[0] || now;
      const retryAfterSec = Math.max(1, Math.ceil((oldestTs + windowMs - now) / 1000));
      const limit = ipExceeded ? maxAttemptsPerIp : maxAttemptsPerAccount;

      res.setHeader('Retry-After', String(retryAfterSec));
      res.setHeader('X-RateLimit-Limit', String(limit));
      res.setHeader('X-RateLimit-Remaining', '0');
      res.setHeader('X-RateLimit-Reset', String(Math.ceil((oldestTs + windowMs) / 1000)));

      res.status(429).json({
        success: false,
        message: `Too many login attempts. Please wait ${retryAfterSec} seconds before trying again.`,
      });
      return;
    }

    // Reserve account attempt eagerly; record IP brute-force bucket only on auth failures
    accountTimes.push(now);
    accountBuckets.set(accountKey, { timestamps: accountTimes });

    const remaining = Math.max(0, maxAttemptsPerAccount - accountTimes.length);
    res.setHeader('X-RateLimit-Limit', String(maxAttemptsPerAccount));
    res.setHeader('X-RateLimit-Remaining', String(remaining));

    res.on('finish', () => {
      if (res.statusCode >= 200 && res.statusCode < 300) {
        accountBuckets.delete(accountKey);
      } else if (res.statusCode === 401 || res.statusCode === 403) {
        const currentIpTimes = pruneAndCount(ipBuckets.get(clientIp), Date.now());
        currentIpTimes.push(Date.now());
        ipBuckets.set(clientIp, { timestamps: currentIpTimes });
      }
    });

    next();
  };
}

export const loginRateLimiter = createLoginRateLimiter();

/**
 * General sliding-window per-IP rate limiter for registration, AI, and export routes.
 */
export function createIpRateLimiter(options: {
  windowMs?: number;
  maxRequests?: number;
  message?: string;
} = {}) {
  const windowMs = options.windowMs ?? 60_000;
  const maxRequests = options.maxRequests ?? 30;
  const message =
    options.message || 'Too many requests from this IP. Please slow down and try again shortly.';
  const buckets = new Map<string, number[]>();

  return (req: Request, res: Response, next: NextFunction): void => {
    // Skip throttling automated unit/API tests running from loopback
    if (process.env.NODE_ENV === 'test') {
      next();
      return;
    }
    const now = Date.now();
    const clientIp =
      (typeof req.ip === 'string' && req.ip) || req.socket?.remoteAddress || 'unknown';
    const cutoff = now - windowMs;
    const recent = (buckets.get(clientIp) || []).filter((ts) => ts > cutoff);

    if (recent.length >= maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((recent[0] + windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({ success: false, message });
      return;
    }

    recent.push(now);
    buckets.set(clientIp, recent);
    if (buckets.size > 2000) {
      for (const [ip, tsList] of buckets.entries()) {
        if (!tsList.some((ts) => ts > cutoff)) buckets.delete(ip);
      }
    }
    next();
  };
}

export const registerRateLimiter = createIpRateLimiter({
  windowMs: 15 * 60_000,
  maxRequests: 10,
  message: 'Too many account registration attempts. Please try again later.',
});

export const aiRateLimiter = createIpRateLimiter({
  windowMs: 60_000,
  maxRequests: 30,
  message: 'AI rate limit reached. Please wait a moment before sending another request.',
});
