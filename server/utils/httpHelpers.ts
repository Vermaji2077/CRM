import { NextFunction, Request, RequestHandler, Response } from 'express';
import { isDbConnected } from '../db/connection';

export class AppError extends Error {
  readonly statusCode: number;

  constructor(statusCode: number, message: string) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
  }
}

/**
 * Wraps an async Express handler so thrown AppErrors map to their HTTP status
 * and unexpected rejections forward to Express error middleware cleanly.
 */
export function asyncHandler<Req extends Request = Request>(
  fn: (req: Req, res: Response, next: NextFunction) => Promise<unknown> | unknown
): RequestHandler {
  return (req: Request, res: Response, next: NextFunction): void => {
    Promise.resolve(fn(req as Req, res, next)).catch((err: any) => {
      if (res.headersSent) {
        next(err);
        return;
      }
      if (err instanceof AppError) {
        res.status(err.statusCode).json({ success: false, message: err.message });
        return;
      }
      next(err);
    });
  };
}

export const requireDbMiddleware: RequestHandler = (_req, res, next) => {
  if (!isDbConnected()) {
    res.status(503).json({ success: false, message: 'Database disconnected.' });
    return;
  }
  next();
};
