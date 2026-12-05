import type { MediaAttachment, MediaKind } from '../types/models';

export interface SelectedMediaItem {
  attachment: MediaAttachment;
  /** 原始 File 对象，仅在当前上传处理阶段使用，不落盘以节省手机空间 */
  rawFile: File;
}

export function detectMediaKind(file: File): MediaKind {
  if (file.type.startsWith('image/')) return 'image';
  if (file.type.startsWith('audio/')) return 'audio';
  if (file.type.startsWith('video/')) return 'video';
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (['jpg', 'jpeg', 'png', 'webp', 'bmp', 'heic'].includes(ext)) return 'image';
  if (['mp3', 'm4a', 'wav', 'aac', 'ogg', 'flac', 'amr'].includes(ext)) return 'audio';
  return 'video';
}

export function inferMimeType(file: File): string {
  if (file.type) return file.type;
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const map: Record<string, string> = {
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
    mp3: 'audio/mpeg',
    m4a: 'audio/mp4',
    wav: 'audio/wav',
    aac: 'audio/aac',
    ogg: 'audio/ogg',
    mp4: 'video/mp4',
    mov: 'video/quicktime',
    webm: 'video/webm',
  };
  return map[ext] ?? 'application/octet-stream';
}

/**
 * 将板书图片等比例压缩为高可读性的 JPEG DataURL，既能看清手写公式，又大幅节省本地空间。
 */
export async function compressImageToDataUrl(
  file: File,
  maxEdge = 1600,
  quality = 0.82
): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`无法读取图片：${file.name}`));
      el.src = objectUrl;
    });

    const scale = Math.min(1, maxEdge / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return await blobToDataUrl(file);
    }
    ctx.drawImage(img, 0, 0, width, height);
    return canvas.toDataURL('image/jpeg', quality);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('文件读取失败'));
    reader.readAsDataURL(blob);
  });
}

export function dataUrlToBase64(dataUrl: string): {
  mimeType: string;
  base64: string;
} {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) {
    return { mimeType: 'application/octet-stream', base64: dataUrl };
  }
  const header = dataUrl.slice(0, commaIdx);
  const mimeMatch = header.match(/data:([^;]+);base64/i);
  return {
    mimeType: mimeMatch?.[1] ?? 'application/octet-stream',
    base64: dataUrl.slice(commaIdx + 1),
  };
}

export async function prepareSelectedMedia(
  files: FileList | File[]
): Promise<SelectedMediaItem[]> {
  const list = Array.from(files);
  const results: SelectedMediaItem[] = [];

  for (const file of list) {
    const kind = detectMediaKind(file);
    const mimeType = inferMimeType(file);
    const attachment: MediaAttachment = {
      id: crypto.randomUUID(),
      kind,
      name: file.name,
      mimeType: kind === 'image' ? 'image/jpeg' : mimeType,
      sizeBytes: file.size,
    };

    if (kind === 'image') {
      attachment.compressedDataUrl = await compressImageToDataUrl(file);
    }

    results.push({ attachment, rawFile: file });
  }

  return results;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
