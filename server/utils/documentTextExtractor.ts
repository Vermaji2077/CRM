import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';
import zlib from 'zlib';

const MAX_EXTRACTED_CHARS = 24_000;
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB decoded limit
const MAX_DOCX_ENTRIES = 200;
const MAX_DOCX_COMPRESSED_ENTRY_BYTES = 4 * 1024 * 1024;
const MAX_DOCX_INFLATED_BYTES = 5 * 1024 * 1024;
const MAX_DOCX_COMPRESSION_RATIO = 50;
const MAX_PDF_INFLATED_STREAM_BYTES = 2 * 1024 * 1024;

function isExecutableOrScriptMagic(buffer: Buffer): boolean {
  if (buffer.length >= 2 && buffer[0] === 0x4d && buffer[1] === 0x5a) return true; // PE / EXE / DLL (MZ)
  if (buffer.length >= 4 && buffer[0] === 0x7f && buffer[1] === 0x45 && buffer[2] === 0x4c && buffer[3] === 0x46) {
    return true; // ELF
  }
  if (buffer.length >= 4) {
    const u32 = buffer.readUInt32BE(0);
    if (u32 === 0xfeedface || u32 === 0xfeedfacf || u32 === 0xcafebabe || u32 === 0xcefaedfe || u32 === 0xcffaedfe) {
      return true; // Mach-O / Java class
    }
  }
  if (buffer.length >= 2 && buffer[0] === 0x23 && buffer[1] === 0x21) return true; // #! shebang script
  return false;
}

export function validateUploadedFileSignature(params: {
  buffer: Buffer;
  fileName: string;
  mimeType: string;
  kind?: 'image' | 'document';
}): { ok: boolean; reason?: string } {
  const { buffer, fileName, mimeType, kind } = params;
  if (!buffer || buffer.length === 0) {
    return { ok: false, reason: 'Uploaded file is empty.' };
  }
  if (buffer.length > MAX_UPLOAD_BYTES) {
    return { ok: false, reason: 'Uploaded file exceeds maximum allowed size (5 MB).' };
  }
  if (isExecutableOrScriptMagic(buffer)) {
    return { ok: false, reason: 'Executable or script file signatures are strictly rejected.' };
  }

  const lower = (fileName || '').toLowerCase();
  const mime = (mimeType || '').toLowerCase();

  if (lower.endsWith('.pdf') || mime === 'application/pdf') {
    const header = buffer.subarray(0, 5).toString('ascii');
    if (header !== '%PDF-') {
      return { ok: false, reason: 'Invalid PDF signature (file header does not match %PDF-).' };
    }
    return { ok: true };
  }

  if (lower.endsWith('.docx') || mime.includes('wordprocessingml')) {
    if (
      buffer.length < 4 ||
      buffer[0] !== 0x50 ||
      buffer[1] !== 0x4b ||
      buffer[2] !== 0x03 ||
      buffer[3] !== 0x04
    ) {
      return { ok: false, reason: 'Invalid DOCX signature (file is not a valid ZIP/OOXML container).' };
    }
    return { ok: true };
  }

  if (kind === 'image' || mime.startsWith('image/')) {
    const isJpeg = buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    const isPng =
      buffer.length >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47;
    const isGif = buffer.length >= 4 && buffer.subarray(0, 4).toString('ascii') === 'GIF8';
    const isWebp =
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP';
    const isBmp = buffer.length >= 2 && buffer[0] === 0x42 && buffer[1] === 0x4d;
    if (!isJpeg && !isPng && !isGif && !isWebp && !isBmp) {
      return { ok: false, reason: 'Invalid or unsupported image file signature.' };
    }
    return { ok: true };
  }

  return { ok: true };
}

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
export function extractDocxText(buffer: Buffer): string {
  const xmlName = Buffer.from('word/document.xml', 'utf8');
  let offset = 0;
  let scannedEntries = 0;
  while (offset + 30 < buffer.length && scannedEntries < MAX_DOCX_ENTRIES) {
    if (buffer.readUInt32LE(offset) !== 0x04034b50) {
      const nextSig = buffer.indexOf(Buffer.from([0x50, 0x4b, 0x03, 0x04]), offset + 1);
      if (nextSig < 0) break;
      offset = nextSig;
      continue;
    }

    scannedEntries += 1;
    const compression = buffer.readUInt16LE(offset + 8);
    const compSize = buffer.readUInt32LE(offset + 18);
    const uncompSize = buffer.readUInt32LE(offset + 22);
    const nameLen = buffer.readUInt16LE(offset + 26);
    const extraLen = buffer.readUInt16LE(offset + 28);
    const nameStart = offset + 30;
    const dataStart = nameStart + nameLen + extraLen;

    if (dataStart > buffer.length) break;

    const entryName = buffer.subarray(nameStart, nameStart + nameLen);
    if (entryName.equals(xmlName) && compSize > 0 && dataStart + compSize <= buffer.length) {
      if (compSize > MAX_DOCX_COMPRESSED_ENTRY_BYTES) break;
      if (uncompSize > MAX_DOCX_INFLATED_BYTES) break;
      if (uncompSize > 0 && uncompSize / compSize > MAX_DOCX_COMPRESSION_RATIO) break;

      const compressedSlice = buffer.subarray(dataStart, dataStart + compSize);
      try {
        const xmlBuf =
          compression === 0
            ? compressedSlice
            : zlib.inflateRawSync(compressedSlice, { maxOutputLength: MAX_DOCX_INFLATED_BYTES });
        if (xmlBuf.length > MAX_DOCX_INFLATED_BYTES) break;
        if (compression !== 0 && xmlBuf.length / compSize > MAX_DOCX_COMPRESSION_RATIO) break;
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
      textChunk = zlib.inflateSync(rawStream, { maxOutputLength: MAX_PDF_INFLATED_STREAM_BYTES }).toString('latin1');
    } catch {
      try {
        textChunk = zlib.inflateRawSync(rawStream, { maxOutputLength: MAX_PDF_INFLATED_STREAM_BYTES }).toString('latin1');
      } catch {
        textChunk = rawStream.subarray(0, MAX_PDF_INFLATED_STREAM_BYTES).toString('latin1');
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

  const sigCheck = validateUploadedFileSignature({
    buffer,
    fileName: params.fileName,
    mimeType: params.mimeType,
    kind: 'document',
  });
  if (!sigCheck.ok) {
    return '';
  }

  if (lower.endsWith('.docx') || mime.includes('wordprocessingml')) {
    return extractDocxText(buffer);
  }
  if (lower.endsWith('.pdf') || mime === 'application/pdf') {
    return extractPdfTextWithPdfJs(buffer);
  }

  return cleanReadableText(buffer.toString('utf8'));
}
