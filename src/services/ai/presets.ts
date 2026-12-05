import type { AiProvider } from '../../types/models';

export interface ModelPreset {
  id: string;
  label: string;
  provider: AiProvider;
  baseUrl: string;
  modelName: string;
  supportsAudioDirect: boolean;
  hint: string;
}

export const MULTIMODAL_PRESETS: ModelPreset[] = [
  {
    id: 'gemini-flash',
    label: 'Google Gemini Flash（推荐：直传图片+长录音）',
    provider: 'gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    modelName: 'gemini-2.5-flash',
    supportsAudioDirect: true,
    hint: '原生支持同时传入多张板书图和课堂录音/录像，性价比高。',
  },
  {
    id: 'gemini-pro',
    label: 'Google Gemini Pro（高精度公式/推理）',
    provider: 'gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    modelName: 'gemini-2.5-pro',
    supportsAudioDirect: true,
    hint: '复杂高数、线代公式推导更精准，同样支持图片与音视频直传。',
  },
  {
    id: 'qwen-vl',
    label: '通义千问 Qwen-VL（OpenAI 兼容识图）',
    provider: 'openai_compatible',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    modelName: 'qwen-vl-max',
    supportsAudioDirect: false,
    hint: '国内访问稳定、板书识图强；上传音视频时需配合语音转写或切 Gemini。',
  },
  {
    id: 'openai-gpt4o',
    label: 'OpenAI 兼容视觉模型（GPT-4o 等）',
    provider: 'openai_compatible',
    baseUrl: 'https://api.openai.com/v1',
    modelName: 'gpt-4o-mini',
    supportsAudioDirect: false,
    hint: '支持自定义中转站 Base URL，适合图片识别。',
  },
];

export const REASONING_PRESETS: ModelPreset[] = [
  {
    id: 'gemini-pro-reason',
    label: 'Google Gemini Pro（笔记整理/解题推理）',
    provider: 'gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    modelName: 'gemini-2.5-pro',
    supportsAudioDirect: true,
    hint: '适合数学推导、结构化总结与复杂题型归类。',
  },
  {
    id: 'deepseek-chat',
    label: 'DeepSeek（国内高性价比推理/整理）',
    provider: 'openai_compatible',
    baseUrl: 'https://api.deepseek.com/v1',
    modelName: 'deepseek-chat',
    supportsAudioDirect: false,
    hint: '中文逻辑整理、分步讲题清晰，费用极低。',
  },
  {
    id: 'qwen-plus',
    label: '通义千问 Qwen-Plus（国内稳定）',
    provider: 'openai_compatible',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    modelName: 'qwen-plus',
    supportsAudioDirect: false,
    hint: '国内直连无需代理，响应快。',
  },
  {
    id: 'kimi-moonshot',
    label: 'Kimi / Moonshot（长文本整理）',
    provider: 'openai_compatible',
    baseUrl: 'https://api.moonshot.cn/v1',
    modelName: 'moonshot-v1-32k',
    supportsAudioDirect: false,
    hint: '适合整理超长课堂转录稿。',
  },
];
