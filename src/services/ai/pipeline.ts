import type {
  AppSettings,
  ChatMessage,
  HomeworkSession,
  Lesson,
  MediaAttachment,
  MethodPattern,
  ModelConfig,
} from '../../types/models';
import {
  callGeminiChat,
  fileToGeminiMediaPart,
  type GeminiMediaPart,
  type GeminiMessage,
} from './geminiClient';
import {
  callOpenAICompatibleChat,
  transcribeWithWhisper,
  type OpenAIMessage,
} from './openaiClient';

export function getReasoningConfig(settings: AppSettings): ModelConfig {
  return settings.useSingleModel ? settings.multimodalModel : settings.reasoningModel;
}

async function runTextOrVisionModel(
  config: ModelConfig,
  systemPrompt: string,
  history: Array<{ role: 'user' | 'assistant'; text: string; imageDataUrls?: string[] }>,
  temperature = 0.3
): Promise<string> {
  if (config.provider === 'gemini') {
    const geminiMsgs: GeminiMessage[] = history.map((h) => ({
      role: h.role === 'assistant' ? 'model' : 'user',
      text: h.text,
      media: h.imageDataUrls?.map((url) => {
        const comma = url.indexOf(',');
        const mimeMatch = url.slice(0, comma).match(/data:([^;]+);base64/i);
        return {
          kind: 'inline' as const,
          mimeType: mimeMatch?.[1] ?? 'image/jpeg',
          data: comma === -1 ? url : url.slice(comma + 1),
        };
      }),
    }));
    return callGeminiChat(config, systemPrompt, geminiMsgs, temperature);
  }

  const openaiMsgs: OpenAIMessage[] = [
    ...(systemPrompt ? [{ role: 'system' as const, text: systemPrompt }] : []),
    ...history.map((h) => ({
      role: h.role,
      text: h.text,
      imageDataUrls: h.imageDataUrls,
    })),
  ];
  return callOpenAICompatibleChat(config, openaiMsgs, temperature);
}

const NOTE_SYSTEM_PROMPT = `你是专为大学本科生服务的「AI 课堂笔记助教」。
请根据提供的板书照片、课堂音视频内容及学生补充说明，整理出一份结构清晰、适合考前复习的高质量课堂笔记。

输出规范（使用简体中文，Markdown 格式，所有数学公式使用标准 LaTeX，行内用 $...$，独立公式用 $$...$$）：
1. **本节核心主题与知识框架**（简要列出本节课讲了哪几大块）
2. **核心概念与定理/公式整理**（完整保留板书公式推导与符号含义，不要遗漏细节）
3. **重点难点与老师强调点**（结合口述内容提炼老师反复强调、容易考的细节）
4. **课后巩固建议**（列出 2-3 个需要课后重点理解或刷题巩固的方向）`;

export async function generateStructuredLessonNote(
  settings: AppSettings,
  courseName: string,
  lessonTitle: string,
  lectureDate: string,
  attachments: MediaAttachment[],
  rawFiles: Map<string, File>,
  userMemo: string,
  onProgress?: (msg: string) => void
): Promise<{ transcriptSummary: string; structuredNote: string }> {
  const multi = settings.multimodalModel;
  const reasoner = getReasoningConfig(settings);

  const imageAttachments = attachments.filter((a) => a.kind === 'image');
  const avAttachments = attachments.filter(
    (a) => a.kind === 'audio' || a.kind === 'video'
  );

  // 如果全部走同一个 Gemini 模型，一次多模态请求即可同时完成识图听音与结构化整理
  if (settings.useSingleModel && multi.provider === 'gemini') {
    const parts: GeminiMediaPart[] = [];

    for (const img of imageAttachments) {
      const file = rawFiles.get(img.id);
      if (img.compressedDataUrl) {
        parts.push(
          await fileToGeminiMediaPart(
            multi,
            file ?? new File([], img.name),
            img.mimeType,
            img.compressedDataUrl,
            onProgress
          )
        );
      }
    }

    for (const av of avAttachments) {
      const file = rawFiles.get(av.id);
      if (!file) {
        throw new Error(`找不到音视频文件：${av.name}，请重新选择后上传`);
      }
      parts.push(
        await fileToGeminiMediaPart(multi, file, av.mimeType, undefined, onProgress)
      );
    }

    onProgress?.('正在结合板书与课堂录音生成结构化笔记...');
    const prompt = `课程名称：${courseName}
课时标题：${lessonTitle}
上课日期：${lectureDate}
学生补充说明：${userMemo.trim() || '无'}

请仔细识别所有板书图片和课堂音视频内容，并按以下两个分隔标记输出：
===RAW_SUMMARY===
（在这里先客观汇总板书文字/公式识别结果以及课堂语音的核心口述记录要点）
===STRUCTURED_NOTE===
（在这里按课堂笔记规范输出完整、美观、可直接复习的结构化 Markdown + LaTeX 笔记）`;

    const rawOutput = await callGeminiChat(
      multi,
      NOTE_SYSTEM_PROMPT,
      [{ role: 'user', text: prompt, media: parts }],
      0.25
    );

    return splitSummaryAndNote(rawOutput);
  }

  // 双模型或 OpenAI 兼容模式：先提取文字与图片，再交给整理模型
  const extractedSections: string[] = [];

  if (avAttachments.length > 0) {
    if (multi.provider === 'gemini') {
      const avParts: GeminiMediaPart[] = [];
      for (const av of avAttachments) {
        const file = rawFiles.get(av.id);
        if (!file) throw new Error(`找不到音视频文件：${av.name}`);
        avParts.push(
          await fileToGeminiMediaPart(multi, file, av.mimeType, undefined, onProgress)
        );
      }
      onProgress?.('正在用识图/听音模型解析课堂音视频...');
      const audioText = await callGeminiChat(
        multi,
        '请忠实转录并整理课堂音视频中的老师讲解内容、例题思路与重点提示，数学符号用 LaTeX 表示。',
        [{ role: 'user', text: `课程：${courseName}｜课时：${lessonTitle}`, media: avParts }],
        0.2
      );
      extractedSections.push(`### 课堂音视频提取内容\n${audioText}`);
    } else {
      for (const av of avAttachments) {
        const file = rawFiles.get(av.id);
        if (!file) throw new Error(`找不到音视频文件：${av.name}`);
        onProgress?.(`正在转写音频：${av.name}...`);
        const text = await transcribeWithWhisper(settings.whisperFallback, file);
        extractedSections.push(`### 音频转写（${av.name}）\n${text}`);
      }
    }
  }

  if (imageAttachments.length > 0) {
    onProgress?.('正在识别板书图片与公式...');
    const imageUrls = imageAttachments
      .map((a) => a.compressedDataUrl)
      .filter((u): u is string => Boolean(u));
    const boardText = await runTextOrVisionModel(
      multi,
      '请精准识别所有课堂板书/PPT截图中的文字、图表结构与数学公式（使用 LaTeX $...$ 或 $$...$$），按页码顺序完整输出，不要漏掉推导步骤。',
      [
        {
          role: 'user',
          text: `课程：${courseName}，课时：${lessonTitle}。请提取这些板书图片中的所有内容。`,
          imageDataUrls: imageUrls,
        },
      ],
      0.15
    );
    extractedSections.push(`### 板书图片识别结果\n${boardText}`);
  }

  if (userMemo.trim()) {
    extractedSections.push(`### 学生补充笔记\n${userMemo.trim()}`);
  }

  const transcriptSummary = extractedSections.join('\n\n') || '（未提供素材，仅按标题整理）';

  onProgress?.(`正在使用 ${reasoner.modelName} 整理结构化笔记...`);
  const structuredNote = await runTextOrVisionModel(
    reasoner,
    NOTE_SYSTEM_PROMPT,
    [
      {
        role: 'user',
        text: `课程名称：${courseName}\n课时标题：${lessonTitle}\n上课日期：${lectureDate}\n\n以下是课堂原始素材提取结果，请整理成结构化复习笔记：\n\n${transcriptSummary}`,
      },
    ],
    0.3
  );

  return { transcriptSummary, structuredNote };
}

function splitSummaryAndNote(output: string): {
  transcriptSummary: string;
  structuredNote: string;
} {
  const rawMarker = '===RAW_SUMMARY===';
  const noteMarker = '===STRUCTURED_NOTE===';
  const noteIdx = output.indexOf(noteMarker);
  if (noteIdx !== -1) {
    const rawIdx = output.indexOf(rawMarker);
    const transcriptSummary =
      rawIdx !== -1 && rawIdx < noteIdx
        ? output.slice(rawIdx + rawMarker.length, noteIdx).trim()
        : '';
    const structuredNote = output.slice(noteIdx + noteMarker.length).trim();
    return { transcriptSummary, structuredNote };
  }
  return {
    transcriptSummary: '',
    structuredNote: output.trim(),
  };
}

export async function askLessonTutor(
  settings: AppSettings,
  courseName: string,
  lesson: Lesson,
  history: ChatMessage[],
  question: string,
  extraImages: MediaAttachment[]
): Promise<string> {
  const hasImages = extraImages.some((i) => Boolean(i.compressedDataUrl));
  const model = hasImages ? settings.multimodalModel : getReasoningConfig(settings);

  const systemPrompt = `你是耐心细致的大学学科助教，正在辅导《${courseName}》中的一节课：「${lesson.title}」。
请结合以下本节课笔记回答学生提问；如果学生问基础概念，尽量用大白话+直观例子解释，公式使用 LaTeX。

【本节课结构化笔记】
${lesson.structuredNote || '（暂无）'}

【补充原始提取内容】
${lesson.transcriptSummary ? lesson.transcriptSummary.slice(0, 4000) : '（无）'}`;

  const msgHistory = history.slice(-10).map((m) => ({
    role: m.role,
    text: m.content,
    imageDataUrls: m.attachments
      ?.map((a) => a.compressedDataUrl)
      .filter((u): u is string => Boolean(u)),
  }));

  msgHistory.push({
    role: 'user',
    text: question,
    imageDataUrls: extraImages
      .map((a) => a.compressedDataUrl)
      .filter((u): u is string => Boolean(u)),
  });

  return runTextOrVisionModel(model, systemPrompt, msgHistory, 0.4);
}

export async function generateLessonReviewItems(
  settings: AppSettings,
  courseName: string,
  lesson: Lesson
): Promise<
  Array<{
    kind: 'choice' | 'short_answer' | 'flashcard';
    question: string;
    options?: string[];
    answer: string;
    explanation: string;
  }>
> {
  const model = getReasoningConfig(settings);
  const systemPrompt = `你是大学课程出题老师。请严格返回一个 JSON 数组，不要输出任何额外解释或 Markdown 代码块以外的多余废话。`;

  const prompt = `根据《${courseName}》-「${lesson.title}」的以下课堂笔记，生成 6 道复习自测题：
- 2 道选择题（kind: "choice"，必须包含 4 个选项 options: ["A. ...", "B. ...", "C. ...", "D. ..."]）
- 2 道简答/计算题（kind: "short_answer"，不需要 options）
- 2 张重点记忆卡片（kind: "flashcard"，question 为正面概念/公式名称，answer 为背面核心定义/结论）

每项 JSON 字段：
{
  "kind": "choice" | "short_answer" | "flashcard",
  "question": "题干或卡片正面（公式用 LaTeX）",
  "options": ["A. ...", "B. ...", "C. ...", "D. ..."],
  "answer": "标准答案（选择题写如 A，简答/卡片写完整答案）",
  "explanation": "解析或记忆技巧"
}

课堂笔记内容：
${lesson.structuredNote.slice(0, 6000)}`;

  const raw = await runTextOrVisionModel(
    model,
    systemPrompt,
    [{ role: 'user', text: prompt }],
    0.35
  );

  const jsonMatch = raw.match(/\[[\s\S]*\]/);
  if (!jsonMatch) {
    throw new Error('模型未返回有效题目 JSON 格式，请重试');
  }
  const parsed = JSON.parse(jsonMatch[0]) as Array<{
    kind: 'choice' | 'short_answer' | 'flashcard';
    question: string;
    options?: string[];
    answer: string;
    explanation: string;
  }>;

  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error('生成的题目列表为空');
  }
  return parsed;
}

export async function askHomeworkTutor(
  settings: AppSettings,
  courseName: string,
  session: HomeworkSession,
  history: ChatMessage[],
  question: string,
  newImages: MediaAttachment[]
): Promise<string> {
  const hasNewImages = newImages.some((i) => Boolean(i.compressedDataUrl));
  const hasHistoryImages =
    history.length === 0 && session.attachments.some((a) => Boolean(a.compressedDataUrl));

  // 如果带有题目图片则优先使用识图模型，纯文本追问使用推理模型
  const model =
    hasNewImages || hasHistoryImages
      ? settings.multimodalModel
      : getReasoningConfig(settings);

  const systemPrompt = `你是大学本科《${courseName}》的 1 对 1 课后作业辅导老师。
辅导原则：
1. 不要一上来只丢一个干巴巴的结果，要按以下结构清晰辅导：
   - **解题切入点 / 思路提示**
   - **涉及的核心知识点与公式**
   - **分步详细推导**（公式用标准 LaTeX $...$ / $$...$$）
   - **常见易错点提醒**
2. 如果学生表示某一步看不懂，请用更基础、更通俗的语言拆解那一步。`;

  const msgHistory = history.map((m) => ({
    role: m.role,
    text: m.content,
    imageDataUrls: m.attachments
      ?.map((a) => a.compressedDataUrl)
      .filter((u): u is string => Boolean(u)),
  }));

  // 首次提问时附带作业会话初始图片
  const attachedUrls = [
    ...(history.length === 0 ? session.attachments : []),
    ...newImages,
  ]
    .map((a) => a.compressedDataUrl)
    .filter((u): u is string => Boolean(u));

  msgHistory.push({
    role: 'user',
    text: question,
    imageDataUrls: attachedUrls,
  });

  return runTextOrVisionModel(model, systemPrompt, msgHistory, 0.3);
}

export async function extractMethodPatternFromHomework(
  settings: AppSettings,
  courseName: string,
  session: HomeworkSession,
  history: ChatMessage[]
): Promise<
  Omit<MethodPattern, 'id' | 'courseId' | 'sourceHomeworkId' | 'createdAt' | 'updatedAt'>
> {
  const model = getReasoningConfig(settings);
  const dialogText = history
    .map((m) => `${m.role === 'user' ? '【学生】' : '【助教】'}\n${m.content}`)
    .join('\n\n');

  const prompt = `请分析以下《${courseName}》课后作业辅导对话，把这道题抽象归纳为一条可供考前复习的「通用题型与解题方法」。
严格输出一个 JSON 对象，不要包含额外解释：
{
  "patternName": "题型名称（简明准确，如：一阶线性微分方程通解求解）",
  "recognitionCues": "题目识别特征（看到什么条件/问法就往这个题型想）",
  "stepByStepMethod": "通用解题步骤套路（支持 Markdown 列表与 LaTeX 公式）",
  "commonPitfalls": "易错坑点与避坑提示",
  "exampleSummary": "本题核心条件与解法简述",
  "tags": ["标签1", "标签2"]
}

作业标题：${session.title}
辅导记录：
${dialogText.slice(0, 7000)}`;

  const raw = await runTextOrVisionModel(
    model,
    '你是擅长归纳题型模板的大学助教，请严格返回合法 JSON 对象。',
    [{ role: 'user', text: prompt }],
    0.25
  );

  const objMatch = raw.match(/\{[\s\S]*\}/);
  if (!objMatch) {
    throw new Error('未能提取出有效 JSON 格式的题型总结，请重试');
  }

  const parsed = JSON.parse(objMatch[0]) as {
    patternName?: string;
    recognitionCues?: string;
    stepByStepMethod?: string;
    commonPitfalls?: string;
    exampleSummary?: string;
    tags?: string[];
  };

  return {
    patternName: parsed.patternName || session.title,
    recognitionCues: parsed.recognitionCues || '暂未识别特征',
    stepByStepMethod: parsed.stepByStepMethod || '暂未提炼步骤',
    commonPitfalls: parsed.commonPitfalls || '注意计算细节与定义域',
    exampleSummary: parsed.exampleSummary || session.questionSummary,
    tags: Array.isArray(parsed.tags) ? parsed.tags.slice(0, 5) : [],
  };
}

export async function testModelConnection(config: ModelConfig): Promise<string> {
  return runTextOrVisionModel(
    config,
    '你是一个连通性测试助手。',
    [{ role: 'user', text: '请仅回复“连接成功”四个字。' }],
    0
  );
}
