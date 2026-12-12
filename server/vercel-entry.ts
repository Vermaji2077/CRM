import type { IncomingMessage, ServerResponse } from 'http';
import app, { ensureDatabaseReady } from './index';

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  await ensureDatabaseReady();
  return app(req as any, res as any);
}
