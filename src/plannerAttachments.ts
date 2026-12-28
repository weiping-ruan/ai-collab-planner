// 从 plannerCore.ts 拆出：附件保存、路径解析与候选识别工具函数（plannerCore 会原样重新导出）
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  AttachmentKind
} from './store';
export const MIME_TO_EXT: Record<string, string> = {
  'image/png': '.png',
  'image/x-png': '.png',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/svg+xml': '.svg',
  'image/bmp': '.bmp',
  'image/heic': '.heic'
};

export function getAttachmentDir(): string {
  return path.join(os.homedir(), '.ai-collab-planner', 'attachments');
}

export function isImagePath(filePath: string): boolean {
  return /\.(png|jpe?g|gif|webp|bmp|svg|heic|tiff?)$/i.test(filePath);
}

const MARKDOWN_EXT_RE = /\.(md|markdown|mdx)$/i;
const TEXT_PREVIEW_EXT_RE = /\.(txt|md|markdown|mdx|log|json|jsonl|yaml|yml|toml|csv|tsv|ini|conf|cfg|xml|sql|sh|bash|zsh|js|mjs|cjs|ts|tsx|jsx|css|scss|less|html|htm|py|rb|go|rs|java|c|h|cpp|hpp|swift|kt|vue|svelte|env)$/i;
const TEXT_PREVIEW_BASENAME_RE = /^(\.gitignore|\.editorconfig|\.npmrc|\.env(?:\.[^.]+)?|makefile|dockerfile|readme|license|changelog)$/i;

export const DEFAULT_TEXT_PREVIEW_MAX_BYTES = 512 * 1024;

export interface TextFilePreviewSuccess {
  ok: true;
  filePath: string;
  name: string;
  ext: string;
  isMarkdown: boolean;
  content: string;
  totalBytes: number;
  shownBytes: number;
  truncated: boolean;
  lineCount: number;
  empty: boolean;
}

export interface TextFilePreviewError {
  ok: false;
  filePath: string;
  name: string;
  errorCode: 'empty_path' | 'not_found' | 'not_file' | 'binary' | 'read_error';
  message: string;
  canOpenExternal: boolean;
}

export type TextFilePreviewResult = TextFilePreviewSuccess | TextFilePreviewError;

export function isMarkdownPath(filePath: string): boolean {
  const clean = String(filePath || '').trim();
  return Boolean(clean && MARKDOWN_EXT_RE.test(clean));
}

export function isTextPreviewablePath(filePath: string): boolean {
  const clean = String(filePath || '').trim();
  if (!clean) return false;
  if (TEXT_PREVIEW_EXT_RE.test(clean)) return true;
  const base = path.basename(clean);
  return TEXT_PREVIEW_BASENAME_RE.test(base);
}

function trimIncompleteUtf8Tail(buf: Buffer): Buffer {
  if (buf.length === 0) return buf;
  let i = buf.length - 1;
  let contCount = 0;
  while (i >= 0 && contCount < 3 && (buf[i] & 0xc0) === 0x80) {
    contCount++;
    i--;
  }
  if (i < 0) return buf.subarray(0, buf.length - contCount);
  const lead = buf[i];
  let expectedLen = 1;
  if ((lead & 0x80) === 0x00) expectedLen = 1;
  else if ((lead & 0xe0) === 0xc0) expectedLen = 2;
  else if ((lead & 0xf0) === 0xe0) expectedLen = 3;
  else if ((lead & 0xf8) === 0xf0) expectedLen = 4;
  else return buf.subarray(0, i);
  const actualLen = buf.length - i;
  return actualLen < expectedLen ? buf.subarray(0, i) : buf;
}

function looksLikeBinaryBuffer(buf: Buffer): boolean {
  const sampleLen = Math.min(buf.length, 8192);
  let suspicious = 0;
  for (let i = 0; i < sampleLen; i++) {
    const b = buf[i];
    if (b === 0x00) return true;
    if (b < 0x09 || (b > 0x0d && b < 0x20 && b !== 0x1b)) {
      suspicious++;
    }
  }
  return sampleLen > 0 && suspicious / sampleLen > 0.2;
}

export async function readTextFilePreview(
  rawPath: string,
  options?: { maxBytes?: number }
): Promise<TextFilePreviewResult> {
  const resolved = resolveUserFilePath(rawPath);
  const name = resolved ? path.basename(resolved) : '文档';
  if (!resolved) {
    return {
      ok: false,
      filePath: '',
      name,
      errorCode: 'empty_path',
      message: '文件路径为空，无法预览',
      canOpenExternal: false
    };
  }

  let stat: fs.Stats;
  try {
    stat = await fs.promises.stat(resolved);
  } catch (err: unknown) {
    const code = (err as NodeJS.ErrnoException | undefined)?.code;
    if (code === 'ENOENT' || code === 'ENOTDIR') {
      return {
        ok: false,
        filePath: resolved,
        name,
        errorCode: 'not_found',
        message: '找不到该文件，可能已被移动、重命名或删除',
        canOpenExternal: false
      };
    }
    return {
      ok: false,
      filePath: resolved,
      name,
      errorCode: 'read_error',
      message: code === 'EACCES' ? '没有权限读取该文件' : '读取文件信息失败',
      canOpenExternal: true
    };
  }

  if (!stat.isFile()) {
    return {
      ok: false,
      filePath: resolved,
      name,
      errorCode: 'not_file',
      message: '该路径不是普通文件，无法按文档预览',
      canOpenExternal: true
    };
  }

  const maxBytes = Math.max(
    1024,
    Math.min(2 * 1024 * 1024, Number(options?.maxBytes) || DEFAULT_TEXT_PREVIEW_MAX_BYTES)
  );
  const totalBytes = stat.size;
  const bytesToRead = Math.min(totalBytes, maxBytes);
  const truncated = totalBytes > maxBytes;

  let rawBuf: Buffer;
  try {
    if (bytesToRead === 0) {
      rawBuf = Buffer.alloc(0);
    } else {
      const fh = await fs.promises.open(resolved, 'r');
      try {
        const alloc = Buffer.allocUnsafe(bytesToRead);
        let offset = 0;
        while (offset < bytesToRead) {
          const { bytesRead } = await fh.read(alloc, offset, bytesToRead - offset, offset);
          if (bytesRead <= 0) break;
          offset += bytesRead;
        }
        rawBuf = offset === bytesToRead ? alloc : alloc.subarray(0, offset);
      } finally {
        await fh.close();
      }
    }
  } catch (err: unknown) {
    const code = (err as NodeJS.ErrnoException | undefined)?.code;
    return {
      ok: false,
      filePath: resolved,
      name,
      errorCode: 'read_error',
      message: code === 'EACCES' ? '没有权限读取该文件内容' : '读取文件内容失败',
      canOpenExternal: true
    };
  }

  if (looksLikeBinaryBuffer(rawBuf)) {
    return {
      ok: false,
      filePath: resolved,
      name,
      errorCode: 'binary',
      message: '该文件包含非文本数据，请改用系统应用打开查看',
      canOpenExternal: true
    };
  }

  const safeBuf = truncated ? trimIncompleteUtf8Tail(rawBuf) : rawBuf;
  let content = safeBuf.toString('utf8');
  if (content.charCodeAt(0) === 0xfeff) {
    content = content.slice(1);
  }
  const normalizedForCount = content.replace(/\r\n/g, '\n');
  const lineCount = normalizedForCount.length === 0 ? 0 : normalizedForCount.split('\n').length;
  const ext = path.extname(resolved).toLowerCase();

  return {
    ok: true,
    filePath: resolved,
    name,
    ext,
    isMarkdown: isMarkdownPath(resolved),
    content,
    totalBytes,
    shownBytes: safeBuf.length,
    truncated,
    lineCount,
    empty: content.trim().length === 0
  };
}

export function createAttachmentId(): string {
  return `att_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function saveBase64ImageAttachment(
  dataUrl: string,
  mimeType?: string,
  originalName?: string
): { name: string; path: string; kind: AttachmentKind } {
  const dir = getAttachmentDir();
  fs.mkdirSync(dir, { recursive: true });

  let detectedMime = (mimeType || '').toLowerCase().trim();
  let base64Body = String(dataUrl || '').trim();
  const dataMatch = base64Body.match(/^data:([^;,]+);base64,([\s\S]+)$/i);
  if (dataMatch) {
    detectedMime = (dataMatch[1] || detectedMime).toLowerCase().trim();
    base64Body = dataMatch[2];
  }

  const cleanB64 = base64Body.replace(/\s+/g, '');
  const buffer = Buffer.from(cleanB64, 'base64');
  if (!cleanB64 || buffer.length === 0) {
    throw new Error('图片数据为空，无法保存');
  }

  let ext = MIME_TO_EXT[detectedMime] || '';
  if (!ext && originalName) {
    const rawExt = path.extname(originalName).toLowerCase();
    if (/^\.(png|jpe?g|gif|webp|bmp|svg|heic)$/.test(rawExt)) {
      ext = rawExt;
    }
  }
  if (!ext) ext = '.png';

  const now = new Date();
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}-${pad2(now.getHours())}${pad2(now.getMinutes())}${pad2(now.getSeconds())}`;
  const rand = Math.random().toString(36).slice(2, 6);
  const fileName = `shot-${stamp}-${rand}${ext}`;
  const fullPath = path.join(dir, fileName);
  fs.writeFileSync(fullPath, buffer);
  return { name: fileName, path: fullPath, kind: 'image' };
}

export function parseAttachmentCandidates(
  rawText: string,
  workspaceRoots: string[] = []
): { path: string; name: string; kind: AttachmentKind }[] {
  const trimmedAll = String(rawText || '').trim();
  if (!trimmedAll) return [];

  let rawLines: string[] = [];
  if (trimmedAll.startsWith('[') && trimmedAll.endsWith(']')) {
    try {
      const parsed = JSON.parse(trimmedAll);
      if (Array.isArray(parsed)) {
        rawLines = parsed.map((v) => String(v || '').trim()).filter(Boolean);
      }
    } catch {
      rawLines = trimmedAll.split(/\r?\n/);
    }
  } else {
    rawLines = trimmedAll.split(/\r?\n/);
  }

  const results: { path: string; name: string; kind: AttachmentKind }[] = [];
  const seen = new Set<string>();

  for (const line of rawLines) {
    let s = line.trim();
    if (!s || s.startsWith('#')) continue;
    if ((s.startsWith('<') && s.endsWith('>')) || (s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
      s = s.slice(1, -1).trim();
    }
    if (!s) continue;

    if (/^file:\/\//i.test(s)) {
      try {
        const u = new URL(s);
        let p = decodeURIComponent(u.pathname);
        if (process.platform === 'win32' && /^\/[A-Za-z]:\//.test(p)) {
          p = p.slice(1);
        }
        s = p;
      } catch {
        s = s.replace(/^file:\/\//i, '');
      }
    } else {
      s = s.replace(/\\([ ()'"&$`!])/g, '$1');
    }

    if (s === '~') {
      s = os.homedir();
    } else if (s.startsWith('~/') || s.startsWith('~\\')) {
      s = path.join(os.homedir(), s.slice(2));
    }

    const tryResolveExisting = (candidate: string): string | null => {
      try {
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
          return path.resolve(candidate);
        }
      } catch {
        // ignore invalid path chars
      }
      return null;
    };

    let resolved: string | null = null;
    if (path.isAbsolute(s)) {
      resolved = tryResolveExisting(s);
    } else {
      for (const root of workspaceRoots) {
        if (!root) continue;
        resolved = tryResolveExisting(path.join(root, s));
        if (resolved) break;
      }
    }

    if (resolved && !seen.has(resolved)) {
      seen.add(resolved);
      results.push({
        path: resolved,
        name: path.basename(resolved),
        kind: isImagePath(resolved) ? 'image' : 'file'
      });
    }
  }

  return results;
}

export function resolveUserFilePath(rawPath: string): string {
  const unwrapped = (rawPath || '').trim().replace(/^(['"])(.*)\1$/, '$2').trim();
  if (!unwrapped) return '';
  if (unwrapped === '~') return os.homedir();
  if (unwrapped.startsWith('~/') || unwrapped.startsWith('~\\')) {
    return path.join(os.homedir(), unwrapped.slice(2));
  }
  return unwrapped;
}
