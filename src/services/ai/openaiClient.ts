import type { AudioWhisperConfig, ModelConfig } from '../../types/models';

export interface OpenAIMessage {
  role: 'system' | 'user' | 'assistant';
  text: string;
  imageDataUrls?: string[];
}

function normalizeOpenAIBase(baseUrl: string): string {
  return baseUrl.replace(/\/+$/, '');
}

export async function callOpenAICompatibleChat(
  config: ModelConfig,
  messages: OpenAIMessage[],
  temperature = 0.3
): Promise<string> {
  if (!config.apiKey.trim()) {
    throw new Error(`请先在「设置」页面填写模型 ${config.modelName} 的 API Key`);
  }

  const base = normalizeOpenAIBase(config.baseUrl);
  const url = `${base}/chat/completions`;

  const formattedMessages = messages.map((m) => {
    if (m.imageDataUrls && m.imageDataUrls.length > 0 && m.role === 'user') {
      const content: Array<Record<string, unknown>> = [];
      for (const imgUrl of m.imageDataUrls) {
        content.push({
          type: 'image_url',
          image_url: { url: imgUrl },
        });
      }
      content.push({ type: 'text', text: m.text });
      return { role: m.role, content };
    }
    return { role: m.role, content: m.text };
  });

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.apiKey.trim()}`,
    },
    body: JSON.stringify({
      model: config.modelName,
      messages: formattedMessages,
      temperature,
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`接口请求失败 (${res.status})：${errText.slice(0, 300)}`);
  }

  const json = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const reply = json.choices?.[0]?.message?.content?.trim() ?? '';
  if (!reply) {
    throw new Error('模型返回内容为空，请检查模型配置');
  }
  return reply;
}

export async function transcribeWithWhisper(
  whisper: AudioWhisperConfig,
  file: File
): Promise<string> {
  if (!whisper.enabled || !whisper.apiKey.trim()) {
    throw new Error(
      '当前「识图/听音模型」为 OpenAI 兼容接口，不支持直接上传音视频；请在【设置】中切换为 Gemini，或开启「专用语音转写接口 (Whisper)」。'
    );
  }

  const base = normalizeOpenAIBase(whisper.baseUrl);
  const form = new FormData();
  form.append('file', file, file.name);
  form.append('model', whisper.modelName || 'whisper-1');

  const res = await fetch(`${base}/audio/transcriptions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${whisper.apiKey.trim()}`,
    },
    body: form,
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`语音转写失败 (${res.status})：${errText.slice(0, 300)}`);
  }

  const json = (await res.json()) as { text?: string };
  return json.text?.trim() ?? '';
}
