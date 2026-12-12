import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';
import zlib from 'zlib';

const MAX_EXTRACTED_CHARS = 24_000;

function cleanReadableText(input: string): string {
  return input
    .replace(/\u0000/g, ' ')
    .replace(/[^\x09\x0A\x0D\x20-\x7E\u00A0-\u024F\u0900-\u097F]/g, ' ')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, MAX_EXTRACTED_CHARS);
}

/**
 * Extracts word/document.xml from a standard ZIP (.docx) buffer using built-in zlib.
 */
function extractDocxText(buffer: Buffer): string {
  const xmlName = Buffer.from('word/document.xml', 'utf8');
  let offset = 0;
  while (offset + 30 < buffer.length) {
    if (buffer.readUInt32LE(offset) !== 0x04034b50) {
      const nextSig = buffer.indexOf(Buffer.from([0x50, 0x4b, 0x03, 0x04]), offset + 1);
      if (nextSig < 0) break;
      offset = nextSig;
      continue;
    }

    const compression = buffer.readUInt16LE(offset + 8);
    const compSize = buffer.readUInt32LE(offset + 18);
    const nameLen = buffer.readUInt16LE(offset + 26);
    const extraLen = buffer.readUInt16LE(offset + 28);
    const nameStart = offset + 30;
    const dataStart = nameStart + nameLen + extraLen;

    if (dataStart > buffer.length) break;

    const entryName = buffer.subarray(nameStart, nameStart + nameLen);
    if (entryName.equals(xmlName) && compSize > 0 && dataStart + compSize <= buffer.length) {
      const compressedSlice = buffer.subarray(dataStart, dataStart + compSize);
      try {
        const xmlBuf =
          compression === 0 ? compressedSlice : zlib.inflateRawSync(compressedSlice);
        const xml = xmlBuf.toString('utf8');
        const text = xml
          .replace(/<\/w:p>/g, '\n')
          .replace(/<w:tab\/>/g, ' ')
          .replace(/<[^>]+>/g, '')
          .replace(/&amp;/g, '&')
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .replace(/&quot;/g, '"')
          .replace(/&#39;/g, "'");
        return cleanReadableText(text);
      } catch {
        break;
      }
    }

    const advance = compSize > 0 ? dataStart + compSize : offset + 4;
    offset = Math.max(offset + 4, advance);
  }
  return '';
}

function unescapePdfString(raw: string): string {
  return raw
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, ' ')
    .replace(/\\\(/g, '(')
    .replace(/\\\)/g, ')')
    .replace(/\\\\/g, '\\');
}

function extractPdfOperatorsFallback(rawChunk: string): string[] {
  const parts: string[] = [];
  const tjMatches = rawChunk.match(/\((?:\\.|[^\\()])*\)\s*Tj/g) || [];
  for (const m of tjMatches) {
    const inner = m.slice(1, m.lastIndexOf(')'));
    const decoded = unescapePdfString(inner).trim();
    if (decoded) parts.push(decoded);
  }

  const tjArrayMatches = rawChunk.match(/\[(?:[^[\]]*)\]\s*TJ/g) || [];
  for (const arr of tjArrayMatches) {
    const strMatches = arr.match(/\((?:\\.|[^\\()])*\)/g) || [];
    const joined = strMatches
      .map((s) => unescapePdfString(s.slice(1, -1)))
      .join('');
    if (joined.trim()) parts.push(joined.trim());
  }
  return parts;
}

function extractPdfStreamsFallback(buffer: Buffer): string {
  const collected: string[] = [];
  const streamToken = Buffer.from('stream', 'ascii');
  const endstreamToken = Buffer.from('endstream', 'ascii');

  let cursor = 0;
  let streamCount = 0;
  while (cursor < buffer.length && streamCount < 160) {
    const startIdx = buffer.indexOf(streamToken, cursor);
    if (startIdx < 0) break;
    streamCount += 1;

    // Ensure token is not inside "endstream"
    if (startIdx >= 3 && buffer.subarray(startIdx - 3, startIdx).toString('ascii') === 'end') {
      cursor = startIdx + streamToken.length;
      continue;
    }

    let dataStart = startIdx + streamToken.length;
    if (buffer[dataStart] === 0x0d && buffer[dataStart + 1] === 0x0a) dataStart += 2;
    else if (buffer[dataStart] === 0x0a || buffer[dataStart] === 0x0d) dataStart += 1;

    const endIdx = buffer.indexOf(endstreamToken, dataStart);
    if (endIdx < 0) break;

    const rawStream = buffer.subarray(dataStart, endIdx);
    let textChunk = '';
    try {
      textChunk = zlib.inflateSync(rawStream).toString('latin1');
    } catch {
      try {
        textChunk = zlib.inflateRawSync(rawStream).toString('latin1');
      } catch {
        textChunk = rawStream.toString('latin1');
      }
    }

    collected.push(...extractPdfOperatorsFallback(textChunk));
    cursor = endIdx + endstreamToken.length;
  }

  if (collected.length === 0) {
    collected.push(...extractPdfOperatorsFallback(buffer.toString('latin1')));
  }

  return cleanReadableText(collected.join('\n'));
}

async function extractPdfTextWithPdfJs(buffer: Buffer): Promise<string> {
  try {
    const pdfjs: any = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const workerPath = path.resolve(process.cwd(), 'node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs');
    if (pdfjs.GlobalWorkerOptions) {
      pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(workerPath).href;
    }

    const standardFontDataUrl =
      pathToFileURL(path.resolve(process.cwd(), 'node_modules/pdfjs-dist/standard_fonts')).href + '/';

    const loadingTask = pdfjs.getDocument({
      data: new Uint8Array(buffer),
      useWorkerFetch: false,
      isEvalSupported: false,
      useSystemFonts: true,
      disableFontFace: true,
      standardFontDataUrl,
      verbosity: 0,
    });

    const doc = await loadingTask.promise;
    const pageLimit = Math.min(doc.numPages || 1, 20);
    const pageTexts: string[] = [];

    for (let p = 1; p <= pageLimit; p += 1) {
      const page = await doc.getPage(p);
      const content = await page.getTextContent();
      const lines: string[] = [];
      let currentLine = '';
      let lastY: number | null = null;

      for (const item of content.items || []) {
        if (!item || typeof item.str !== 'string') continue;
        const y = Array.isArray(item.transform) ? Number(item.transform[5]) : null;
        if (lastY !== null && y !== null && Math.abs(y - lastY) > 3 && currentLine.trim()) {
          lines.push(currentLine.trim());
          currentLine = '';
        }
        currentLine += item.str;
        if (item.hasEOL) {
          if (currentLine.trim()) lines.push(currentLine.trim());
          currentLine = '';
          lastY = null;
        } else {
          if (!currentLine.endsWith(' ') && item.str && !item.str.endsWith(' ')) {
            currentLine += ' ';
          }
          if (y !== null) lastY = y;
        }
      }
      if (currentLine.trim()) lines.push(currentLine.trim());
      if (lines.length > 0) pageTexts.push(lines.join('\n'));
    }

    await doc.destroy?.();
    const extracted = cleanReadableText(pageTexts.join('\n\n'));
    if (extracted) return extracted;
  } catch (err: any) {
    if (process.env.NODE_ENV !== 'test') {
      console.warn('pdfjs-dist extraction fell back to stream parser:', err?.message || err);
    }
  }

  return extractPdfStreamsFallback(buffer);
}

/**
 * Finds the first embedded JPEG image inside a scanned / image-only PDF so Vision/OCR can read it.
 */
export function extractEmbeddedJpegFromPdf(base64Data?: string): string | null {
  if (!base64Data) return null;
  const buffer = Buffer.from(base64Data, 'base64');
  const soi = Buffer.from([0xff, 0xd8, 0xff]);
  const eoi = Buffer.from([0xff, 0xd9]);

  const start = buffer.indexOf(soi);
  if (start < 0) return null;
  const end = buffer.indexOf(eoi, start + 3);
  if (end < 0 || end - start < 512 || end - start > 4 * 1024 * 1024) return null;

  const jpegBuf = buffer.subarray(start, end + 2);
  return `data:image/jpeg;base64,${jpegBuf.toString('base64')}`;
}

let ocrQueue: Promise<unknown> = Promise.resolve();
let ocrWorkerPromise: Promise<any> | null = null;

async function getOcrWorker() {
  if (!ocrWorkerPromise) {
    ocrWorkerPromise = (async () => {
      const { createWorker } = await import('tesseract.js');
      const bestLangDir = path.resolve(
        process.cwd(),
        'node_modules/@tesseract.js-data/eng/4.0.0_best_int'
      );
      const stdLangDir = path.resolve(
        process.cwd(),
        'node_modules/@tesseract.js-data/eng/4.0.0'
      );
      const localLangPath = fs.existsSync(bestLangDir)
        ? bestLangDir
        : fs.existsSync(stdLangDir)
        ? stdLangDir
        : undefined;

      return createWorker('eng', 1, {
        ...(localLangPath ? { langPath: localLangPath, cacheMethod: 'none' } : {}),
        gzip: true,
        logger: () => {},
        errorHandler: () => {},
      });
    })().catch((err) => {
      ocrWorkerPromise = null;
      throw err;
    });
  }
  return ocrWorkerPromise;
}

/**
 * Runs local offline Tesseract OCR on an uploaded JPEG/PNG/BMP image data URL.
 */
export async function extractTextFromImageDataUrl(dataUrl?: string): Promise<string> {
  if (!dataUrl || typeof dataUrl !== 'string') return '';
  const match = dataUrl.match(/^data:image\/[a-zA-Z0-9+.-]+;base64,(.+)$/s);
  if (!match) return '';

  const imgBuffer = Buffer.from(match[1], 'base64');
  if (imgBuffer.length < 64) return '';

  const runJob = async (): Promise<string> => {
    try {
      const worker = await getOcrWorker();
      const result = await worker.recognize(imgBuffer);
      return cleanReadableText(String(result?.data?.text || ''));
    } catch (err: any) {
      if (process.env.NODE_ENV !== 'test') {
        console.warn('Tesseract OCR extraction warning:', err?.message || err);
      }
      return '';
    }
  };

  const queued = ocrQueue.then(runJob, runJob);
  ocrQueue = queued.catch(() => {});
  return queued;
}

export async function extractTextFromUploadedDocument(params: {
  fileName: string;
  mimeType: string;
  textContent?: string;
  base64Data?: string;
}): Promise<string> {
  if (params.textContent && params.textContent.trim()) {
    return cleanReadableText(params.textContent);
  }
  if (!params.base64Data) {
    return '';
  }

  const buffer = Buffer.from(params.base64Data, 'base64');
  const lower = (params.fileName || '').toLowerCase();
  const mime = (params.mimeType || '').toLowerCase();

  if (lower.endsWith('.docx') || mime.includes('wordprocessingml')) {
    return extractDocxText(buffer);
  }
  if (lower.endsWith('.pdf') || mime === 'application/pdf') {
    return extractPdfTextWithPdfJs(buffer);
  }

  return cleanReadableText(buffer.toString('utf8'));
}
