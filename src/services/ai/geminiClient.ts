import type { ModelConfig } from '../../types/models';
import { dataUrlToBase64 } from '../../utils/media';

export interface GeminiMediaPart {
  kind: 'inline' | 'fileUri';
  mimeType: string;
  data?: string;
  fileUri?: string;
}

export interface GeminiMessage {
  role: 'user' | 'model';
  text: string;
  media?: GeminiMediaPart[];
}

function normalizeGeminiApiRoot(baseUrl: string): {
  apiRoot: string;
  uploadRoot: string;
} {
  const trimmed = baseUrl.replace(/\/+$/, '');
  const versionMatch = trimmed.match(/^(.*)\/(v1beta|v1)$/i);
  if (versionMatch) {
    const hostRoot = versionMatch[1];
    const ver = versionMatch[2];
    return {
      apiRoot: `${hostRoot}/${ver}`,
      uploadRoot: `${hostRoot}/upload/${ver}`,
    };
  }
  return {
    apiRoot: `${trimmed}/v1beta`,
    uploadRoot: `${trimmed}/upload/v1beta`,
  };
}

/**
 * 通过 Gemini Files API 上传大体积音视频文件（支持几十分钟课堂录音/录像）
 */
export async function uploadFileToGemini(
  config: ModelConfig,
  file: File,
  mimeType: string,
  onProgress?: (msg: string) => void
): Promise<string> {
  const { apiRoot, uploadRoot } = normalizeGeminiApiRoot(config.baseUrl);

  onProgress?.(`正在初始化上传：${file.name}...`);
  const startRes = await fetch(`${uploadRoot}/files?key=${encodeURIComponent(config.apiKey)}`, {
    method: 'POST',
    headers: {
      'X-Goog-Upload-Protocol': 'resumable',
      'X-Goog-Upload-Command': 'start',
      'X-Goog-Upload-Header-Content-Length': String(file.size),
      'X-Goog-Upload-Header-Content-Type': mimeType,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ file: { display_name: file.name } }),
  });

  if (!startRes.ok) {
    const errText = await startRes.text();
    throw new Error(`初始化媒体上传失败 (${startRes.status})：${errText}`);
  }

  const uploadUrl = startRes.headers.get('X-Goog-Upload-URL');
  if (!uploadUrl) {
    throw new Error('媒体上传响应缺少 X-Goog-Upload-URL');
  }

  onProgress?.(`正在上传音视频到 Gemini（${(file.size / (1024 * 1024)).toFixed(1)} MB）...`);
  const uploadRes = await fetch(uploadUrl, {
    method: 'POST',
    headers: {
      'Content-Length': String(file.size),
      'X-Goog-Upload-Offset': '0',
      'X-Goog-Upload-Command': 'upload, finalize',
    },
    body: file,
  });

  if (!uploadRes.ok) {
    const errText = await uploadRes.text();
    throw new Error(`上传媒体文件失败 (${uploadRes.status})：${errText}`);
  }

  const uploaded = (await uploadRes.json()) as {
    file?: { name?: string; uri?: string; state?: string };
  };
  const fileUri = uploaded.file?.uri;
  const fileName = uploaded.file?.name;
  let state = uploaded.file?.state;

  if (!fileUri || !fileName) {
    throw new Error('Gemini 文件上传未返回有效的 fileUri');
  }

  // 视频或大音频需要等待服务端转码就绪
  let attempts = 0;
  while (state === 'PROCESSING' && attempts < 45) {
    attempts += 1;
    onProgress?.(`云端正在解析音视频（${attempts * 2}s）...`);
    await new Promise((r) => setTimeout(r, 2000));
    const checkRes = await fetch(
      `${apiRoot}/${fileName}?key=${encodeURIComponent(config.apiKey)}`
    );
    if (!checkRes.ok) continue;
    const checkData = (await checkRes.json()) as { state?: string };
    state = checkData.state;
    if (state === 'FAILED') {
      throw new Error(`云端处理媒体文件失败：${file.name}`);
    }
  }

  return fileUri;
}

export async function fileToGeminiMediaPart(
  config: ModelConfig,
  file: File,
  mimeType: string,
  compressedImageDataUrl?: string,
  onProgress?: (msg: string) => void
): Promise<GeminiMediaPart> {
  if (compressedImageDataUrl) {
    const parsed = dataUrlToBase64(compressedImageDataUrl);
    return {
      kind: 'inline',
      mimeType: parsed.mimeType,
      data: parsed.base64,
    };
  }

  // 小于 6MB 的音频直接走 inlineData，大音视频走 Files API
  if (file.size <= 6 * 1024 * 1024) {
    const buf = await file.arrayBuffer();
    const bytes = new Uint8Array(buf);
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
    }
    return {
      kind: 'inline',
      mimeType,
      data: btoa(binary),
    };
  }

  const fileUri = await uploadFileToGemini(config, file, mimeType, onProgress);
  return {
    kind: 'fileUri',
    mimeType,
    fileUri,
  };
}

export async function callGeminiChat(
  config: ModelConfig,
  systemInstruction: string,
  messages: GeminiMessage[],
  temperature = 0.3
): Promise<string> {
  if (!config.apiKey.trim()) {
    throw new Error('请先在「设置」页面填写 Gemini API Key');
  }
  const { apiRoot } = normalizeGeminiApiRoot(config.baseUrl);
  const url = `${apiRoot}/models/${encodeURIComponent(config.modelName)}:generateContent?key=${encodeURIComponent(config.apiKey.trim())}`;

  const contents = messages.map((msg) => {
    const parts: Record<string, unknown>[] = [];
    if (msg.media) {
      for (const m of msg.media) {
        if (m.kind === 'inline' && m.data) {
          parts.push({
            inlineData: {
              mimeType: m.mimeType,
              data: m.data,
            },
          });
        } else if (m.kind === 'fileUri' && m.fileUri) {
          parts.push({
            fileData: {
              mimeType: m.mimeType,
              fileUri: m.fileUri,
            },
          });
        }
      }
    }
    if (msg.text) {
      parts.push({ text: msg.text });
    }
    return {
      role: msg.role,
      parts,
    };
  });

  const body: Record<string, unknown> = {
    contents,
    generationConfig: {
      temperature,
    },
  };

  if (systemInstruction.trim()) {
    body.systemInstruction = {
      parts: [{ text: systemInstruction }],
    };
  }

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini 请求失败 (${res.status})：${errText.slice(0, 300)}`);
  }

  const json = (await res.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };
  const text =
    json.candidates?.[0]?.content?.parts
      ?.map((p) => p.text ?? '')
      .join('')
      .trim() ?? '';

  if (!text) {
    throw new Error('Gemini 返回内容为空，请检查模型名称或输入内容');
  }
  return text;
}
