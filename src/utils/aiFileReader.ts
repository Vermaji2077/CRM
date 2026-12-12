export const MAX_CHAT_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

export const SUPPORTED_UPLOAD_ACCEPT =
  'image/png,image/jpeg,image/webp,image/gif,.pdf,.docx,.txt,.csv,.tsv,.json,.md,.eml,.vcf';

const TEXT_EXTENSIONS = ['.txt', '.csv', '.tsv', '.json', '.md', '.eml', '.vcf', '.log', '.xml', '.html'];

export interface PreparedChatAttachment {
  name: string;
  mimeType: string;
  sizeBytes: number;
  kind: 'image' | 'document';
  dataUrl?: string;
  base64Data?: string;
  textContent?: string;
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });
}

function readAsText(file: File): Promise<string> {
  if (typeof file.text === 'function') {
    return file.text();
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read document text.'));
    reader.readAsText(file);
  });
}

function normalizeImageMime(mime: string, fileName: string): string {
  const lowerMime = (mime || '').toLowerCase();
  if (lowerMime === 'image/jpg') return 'image/jpeg';
  if (lowerMime.startsWith('image/')) return lowerMime;
  const lowerName = (fileName || '').toLowerCase();
  if (lowerName.endsWith('.png')) return 'image/png';
  if (lowerName.endsWith('.webp')) return 'image/webp';
  if (lowerName.endsWith('.gif')) return 'image/gif';
  return 'image/jpeg';
}

function normalizeImageDataUrl(dataUrl: string, targetMime: string): string {
  if (!dataUrl) return dataUrl;
  if (dataUrl.startsWith('data:image/jpg;')) {
    return dataUrl.replace(/^data:image\/jpg;/i, 'data:image/jpeg;');
  }
  if (!dataUrl.startsWith('data:image/')) {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx >= 0) {
      return `data:${targetMime};base64,${dataUrl.slice(commaIdx + 1)}`;
    }
  }
  return dataUrl;
}

async function compressImageDataUrlIfNeeded(dataUrl: string, mimeType: string): Promise<string> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return dataUrl;
  }

  // Convert WEBP/GIF unconditionally to JPEG so Tesseract/Leptonica OCR can always decode them,
  // and skip re-encoding small JPG/PNG files (< ~260 KB).
  const needsFormatConvert = mimeType === 'image/webp' || mimeType === 'image/gif';
  if (!needsFormatConvert && dataUrl.length < 350_000) {
    return dataUrl;
  }

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image decode failed'));
      el.src = dataUrl;
    });

    const maxDim = 1400;
    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    const width = Math.max(1, Math.round((img.width || 800) * scale));
    const height = Math.max(1, Math.round((img.height || 600) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return dataUrl;

    ctx.drawImage(img, 0, 0, width, height);
    const compressed = canvas.toDataURL('image/jpeg', 0.88);
    return needsFormatConvert || compressed.length < dataUrl.length ? compressed : dataUrl;
  } catch {
    return dataUrl;
  }
}

export async function prepareChatAttachment(file: File): Promise<PreparedChatAttachment> {
  if (!file) {
    throw new Error('No file selected.');
  }
  if (file.size > MAX_CHAT_UPLOAD_BYTES) {
    throw new Error(`File "${file.name}" exceeds the 5 MB upload limit.`);
  }

  const lowerName = file.name.toLowerCase();
  const mime = (file.type || '').toLowerCase();
  const isImage = mime.startsWith('image/') || /\.(png|jpe?g|webp|gif)$/i.test(lowerName);

  if (isImage) {
    const normalizedMime = normalizeImageMime(mime, lowerName);
    const rawDataUrl = normalizeImageDataUrl(await readAsDataUrl(file), normalizedMime);
    const optimizedUrl = await compressImageDataUrlIfNeeded(rawDataUrl, normalizedMime);
    return {
      name: file.name,
      mimeType: normalizedMime,
      sizeBytes: file.size,
      kind: 'image',
      dataUrl: optimizedUrl,
    };
  }

  const isTextDoc =
    mime.startsWith('text/') ||
    mime === 'application/json' ||
    mime === 'text/csv' ||
    TEXT_EXTENSIONS.some((ext) => lowerName.endsWith(ext));

  if (isTextDoc) {
    const text = (await readAsText(file)).slice(0, 20000);
    return {
      name: file.name,
      mimeType: mime || 'text/plain',
      sizeBytes: file.size,
      kind: 'document',
      textContent: text,
    };
  }

  const isSupportedBinaryDoc =
    mime === 'application/pdf' ||
    mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    lowerName.endsWith('.pdf') ||
    lowerName.endsWith('.docx');

  if (isSupportedBinaryDoc) {
    const dataUrl = await readAsDataUrl(file);
    const commaIdx = dataUrl.indexOf(',');
    const base64Data = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
    return {
      name: file.name,
      mimeType: mime || (lowerName.endsWith('.pdf') ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'),
      sizeBytes: file.size,
      kind: 'document',
      base64Data,
    };
  }

  throw new Error(
    `Unsupported file type for "${file.name}". Upload PNG, JPG, WEBP, GIF, PDF, DOCX, CSV, TXT, JSON, EML, or VCF.`
  );
}
