import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

function sanitizeFilename(name: string): string {
  return name.replace(/[\\/:*?"<>|]/g, '_').trim() || 'note';
}

export async function exportMarkdownFile(
  filenameBase: string,
  markdownContent: string
): Promise<string> {
  const safeName = `${sanitizeFilename(filenameBase)}.md`;

  if (Capacitor.isNativePlatform()) {
    const saved = await Filesystem.writeFile({
      path: safeName,
      data: markdownContent,
      directory: Directory.Cache,
      encoding: Encoding.UTF8,
    });
    await Share.share({
      title: safeName,
      url: saved.uri,
      dialogTitle: '分享或保存 Markdown 笔记',
    });
    return `已调起系统分享：${safeName}`;
  }

  const blob = new Blob([markdownContent], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  return `已下载文件：${safeName}`;
}

export function printNoteAsPdf(): void {
  window.print();
}
