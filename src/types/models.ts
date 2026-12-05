export type MediaKind = 'image' | 'audio' | 'video';

export interface MediaAttachment {
  id: string;
  kind: MediaKind;
  name: string;
  mimeType: string;
  sizeBytes: number;
  /** 仅图片保留压缩后的 DataURL 用于轻量存档与预览，大音视频不持久化原文件 */
  compressedDataUrl?: string;
}

export interface Course {
  id: string;
  name: string;
  semester: string;
  teacher: string;
  color: string;
  createdAt: number;
  updatedAt: number;
}

export type LessonStatus = 'draft' | 'processing' | 'ready' | 'error';

export interface Lesson {
  id: string;
  courseId: string;
  title: string;
  lectureDate: string;
  userMemo: string;
  attachments: MediaAttachment[];
  transcriptSummary: string;
  structuredNote: string;
  status: LessonStatus;
  errorMessage?: string;
  createdAt: number;
  updatedAt: number;
}

export interface ChatMessage {
  id: string;
  parentId: string;
  role: 'user' | 'assistant';
  content: string;
  attachments?: MediaAttachment[];
  createdAt: number;
}

export type ReviewKind = 'choice' | 'short_answer' | 'flashcard';

export interface ReviewItem {
  id: string;
  lessonId: string;
  courseId: string;
  kind: ReviewKind;
  question: string;
  options?: string[];
  answer: string;
  explanation: string;
  mastered: boolean;
  createdAt: number;
}

export interface HomeworkSession {
  id: string;
  courseId: string;
  title: string;
  questionSummary: string;
  attachments: MediaAttachment[];
  createdAt: number;
  updatedAt: number;
}

export interface MethodPattern {
  id: string;
  courseId: string;
  sourceHomeworkId?: string;
  patternName: string;
  recognitionCues: string;
  stepByStepMethod: string;
  commonPitfalls: string;
  exampleSummary: string;
  tags: string[];
  createdAt: number;
  updatedAt: number;
}

export type AiProvider = 'gemini' | 'openai_compatible';

export interface ModelConfig {
  provider: AiProvider;
  baseUrl: string;
  apiKey: string;
  modelName: string;
}

export interface AudioWhisperConfig {
  enabled: boolean;
  baseUrl: string;
  apiKey: string;
  modelName: string;
}

export interface AppSettings {
  id: string;
  /** 是否将「识图/听音模型」同时用于「笔记整理/助教问答/作业辅导」 */
  useSingleModel: boolean;
  multimodalModel: ModelConfig;
  reasoningModel: ModelConfig;
  /** 当使用非原生支持音频的 OpenAI 兼容模型时，可选配置专用 Whisper 转写接口 */
  whisperFallback: AudioWhisperConfig;
  updatedAt: number;
}
