import type { NextFunction, Request, Response } from 'express';
import zlib from 'node:zlib';

const MIN_COMPRESS_BYTES = 1024;
const COMPRESSIBLE_CONTENT_TYPE =
  /^(?:text\/|application\/(?:json|javascript|xml|manifest\+json)|image\/svg\+xml)|\+(?:json|xml)(?:;|$)/i;

function isCompressible(contentType: unknown): boolean {
  if (!contentType) return false;
  const raw = Array.isArray(contentType) ? contentType.join(',') : String(contentType);
  if (/text\/event-stream/i.test(raw)) return false;
  return COMPRESSIBLE_CONTENT_TYPE.test(raw.split(';')[0].trim());
}

function toBuffer(chunk: unknown, encoding?: BufferEncoding): Buffer {
  if (Buffer.isBuffer(chunk)) return chunk;
  if (typeof chunk === 'string') return Buffer.from(chunk, encoding || 'utf8');
  if (chunk instanceof Uint8Array) return Buffer.from(chunk);
  return Buffer.alloc(0);
}

/**
 * Lightweight zero-dependency gzip compression middleware using Node's built-in zlib.
 * Compresses text/JSON/JS/CSS/SVG responses >= 1KB when the client accepts gzip.
 */
export function gzipCompression() {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (req.method === 'HEAD') {
      next();
      return;
    }

    const acceptEncoding = req.headers['accept-encoding'];
    const acceptsGzip = /\bgzip\b/i.test(
      typeof acceptEncoding === 'string' ? acceptEncoding : String(acceptEncoding ?? '')
    );

    if (!acceptsGzip) {
      next();
      return;
    }

    res.vary('Accept-Encoding');

    const origWrite = res.write.bind(res) as (...args: unknown[]) => boolean;
    const origEnd = res.end.bind(res) as (...args: unknown[]) => Response;

    let decided = false;
    let shouldCompress = false;
    let gzipStream: zlib.Gzip | null = null;
    const bufferedChunks: Buffer[] = [];
    let bufferedBytes = 0;

    const cleanupStreams = () => {
      bufferedChunks.length = 0;
    };

    const evaluateHeaders = (): boolean => {
      if (decided) return shouldCompress;
      if (res.headersSent) {
        decided = true;
        shouldCompress = false;
        return false;
      }
      if (res.statusCode === 204 || res.statusCode === 304) {
        decided = true;
        shouldCompress = false;
        return false;
      }
      if (res.getHeader('Content-Encoding')) {
        decided = true;
        shouldCompress = false;
        return false;
      }
      const cacheControl = String(res.getHeader('Cache-Control') || '');
      if (/\bno-transform\b/i.test(cacheControl)) {
        decided = true;
        shouldCompress = false;
        return false;
      }
      if (!isCompressible(res.getHeader('Content-Type'))) {
        decided = true;
        shouldCompress = false;
        return false;
      }
      const knownLen = Number(res.getHeader('Content-Length'));
      if (Number.isFinite(knownLen) && knownLen > 0 && knownLen < MIN_COMPRESS_BYTES) {
        decided = true;
        shouldCompress = false;
        return false;
      }
      return true;
    };

    const startGzipStream = (): zlib.Gzip => {
      decided = true;
      shouldCompress = true;
      res.removeHeader('Content-Length');
      const etag = res.getHeader('ETag');
      if (typeof etag === 'string' && !etag.startsWith('W/')) {
        res.setHeader('ETag', `W/${etag}`);
      }
      res.setHeader('Content-Encoding', 'gzip');

      const gz = zlib.createGzip({ level: 6 });
      let gzPausedForSocket = false;
      let emittingDrain = false;

      const emitDrainSafely = () => {
        if (emittingDrain || res.writableEnded) return;
        emittingDrain = true;
        try {
          res.emit('drain');
        } finally {
          emittingDrain = false;
        }
      };

      const onSocketDrain = () => {
        gzPausedForSocket = false;
        gz.resume();
      };

      gz.on('data', (compressed: Buffer) => {
        const socketReady = origWrite(compressed);
        if (!socketReady && !gzPausedForSocket) {
          gzPausedForSocket = true;
          gz.pause();
          res.once('drain', onSocketDrain);
        }
      });

      gz.on('drain', () => {
        if (!gzPausedForSocket) {
          emitDrainSafely();
        }
      });

      gz.on('end', () => {
        res.off('drain', onSocketDrain);
        if (!res.writableEnded) origEnd();
      });

      gz.on('error', () => {
        res.off('drain', onSocketDrain);
        cleanupStreams();
        if (!res.writableEnded) origEnd();
      });

      res.once('close', () => {
        res.off('drain', onSocketDrain);
        if (!gz.destroyed) gz.destroy();
      });

      for (const part of bufferedChunks) {
        gz.write(part);
      }
      bufferedChunks.length = 0;
      gzipStream = gz;
      return gz;
    };

    res.write = ((chunk: unknown, encodingOrCb?: unknown, cb?: unknown): boolean => {
      const encoding = typeof encodingOrCb === 'string' ? (encodingOrCb as BufferEncoding) : undefined;
      const callback =
        typeof encodingOrCb === 'function'
          ? (encodingOrCb as () => void)
          : typeof cb === 'function'
          ? (cb as () => void)
          : undefined;

      if (decided) {
        if (shouldCompress && gzipStream) {
          return gzipStream.write(toBuffer(chunk, encoding), callback);
        }
        return origWrite(chunk, encodingOrCb, cb);
      }

      if (!evaluateHeaders()) {
        return origWrite(chunk, encodingOrCb, cb);
      }

      const buf = toBuffer(chunk, encoding);
      if (buf.length > 0) {
        bufferedChunks.push(buf);
        bufferedBytes += buf.length;
      }

      if (bufferedBytes >= MIN_COMPRESS_BYTES) {
        const gz = startGzipStream();
        if (callback) callback();
        return !gz.writableNeedDrain;
      }

      if (callback) callback();
      return true;
    }) as Response['write'];

    res.end = ((chunkOrCb?: unknown, encodingOrCb?: unknown, cb?: unknown): Response => {
      const hasChunk = chunkOrCb !== undefined && typeof chunkOrCb !== 'function';
      const encoding = typeof encodingOrCb === 'string' ? (encodingOrCb as BufferEncoding) : undefined;
      const callback =
        typeof chunkOrCb === 'function'
          ? (chunkOrCb as () => void)
          : typeof encodingOrCb === 'function'
          ? (encodingOrCb as () => void)
          : typeof cb === 'function'
          ? (cb as () => void)
          : undefined;

      if (callback) {
        res.once('finish', callback);
      }

      if (decided && shouldCompress && gzipStream) {
        if (hasChunk) {
          const buf = toBuffer(chunkOrCb, encoding);
          if (buf.length > 0) gzipStream.write(buf);
        }
        gzipStream.end();
        return res;
      }

      if (decided && !shouldCompress) {
        return origEnd(chunkOrCb, encodingOrCb, cb);
      }

      if (hasChunk) {
        const buf = toBuffer(chunkOrCb, encoding);
        if (buf.length > 0) {
          bufferedChunks.push(buf);
          bufferedBytes += buf.length;
        }
      }

      if (!evaluateHeaders() || bufferedBytes < MIN_COMPRESS_BYTES) {
        decided = true;
        shouldCompress = false;
        const combined =
          bufferedChunks.length <= 1 ? bufferedChunks[0] : Buffer.concat(bufferedChunks);
        bufferedChunks.length = 0;
        return combined && combined.length > 0 ? origEnd(combined) : origEnd();
      }

      const gz = startGzipStream();
      gz.end();
      return res;
    }) as Response['end'];

    next();
  };
}
