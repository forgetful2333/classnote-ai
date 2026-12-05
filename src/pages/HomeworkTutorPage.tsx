import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ImagePlus, Lightbulb, Send, Sparkles, X } from 'lucide-react';
import { MarkdownView } from '../components/MarkdownView';
import { db, getOrInitSettings } from '../db/database';
import {
  askHomeworkTutor,
  extractMethodPatternFromHomework,
} from '../services/ai/pipeline';
import type { ChatMessage, MediaAttachment, MethodPattern } from '../types/models';
import { prepareSelectedMedia } from '../utils/media';

interface HomeworkTutorPageProps {
  courseId: string;
  homeworkId: string;
  onPatternSaved: () => void;
}

export function HomeworkTutorPage({
  courseId,
  homeworkId,
  onPatternSaved,
}: HomeworkTutorPageProps) {
  const [titleDraft, setTitleDraft] = useState('');
  const [inputText, setInputText] = useState('');
  const [pendingImages, setPendingImages] = useState<MediaAttachment[]>([]);
  const [sending, setSending] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [toast, setToast] = useState('');

  // 提炼题型预览弹窗
  const [patternDraft, setPatternDraft] = useState<{
    patternName: string;
    recognitionCues: string;
    stepByStepMethod: string;
    commonPitfalls: string;
    exampleSummary: string;
    tagsText: string;
  } | null>(null);

  const course = useLiveQuery(() => db.courses.get(courseId), [courseId]);
  const session = useLiveQuery(
    () => db.homeworkSessions.get(homeworkId),
    [homeworkId]
  );
  const messages =
    useLiveQuery(
      () => db.chatMessages.where('parentId').equals(homeworkId).sortBy('createdAt'),
      [homeworkId]
    ) ?? [];

  useEffect(() => {
    if (session) {
      setTitleDraft(session.title);
    }
  }, [session?.id]);

  async function handleSelectImages(e: React.ChangeEvent<HTMLInputElement>) {
    if (!e.target.files || e.target.files.length === 0) return;
    const prepared = await prepareSelectedMedia(e.target.files);
    const imgs = prepared
      .filter((p) => p.attachment.kind === 'image')
      .map((p) => p.attachment);
    setPendingImages((prev) => [...prev, ...imgs]);
    e.target.value = '';
  }

  async function handleSend(preset?: string) {
    if (!session || !course) return;
    const text = (preset ?? inputText).trim();
    if (!text && pendingImages.length === 0) return;

    setSending(true);
    setErrorMsg('');

    const content = text || '请帮我看看这道作业题，我卡住了，请一步步辅导我。';
    const attached = [...pendingImages];
    setInputText('');
    setPendingImages([]);

    const userMsg: ChatMessage = {
      id: crypto.randomUUID(),
      parentId: homeworkId,
      role: 'user',
      content,
      attachments: attached,
      createdAt: Date.now(),
    };
    await db.chatMessages.add(userMsg);

    // 首次提问同步记录作业摘要和标题
    if (messages.length === 0) {
      const nextTitle =
        titleDraft.startsWith('作业答疑 #') && text
          ? text.slice(0, 22)
          : titleDraft;
      await db.homeworkSessions.update(homeworkId, {
        title: nextTitle,
        questionSummary: content.slice(0, 120),
        attachments: attached,
        updatedAt: Date.now(),
      });
      setTitleDraft(nextTitle);
    } else {
      await db.homeworkSessions.update(homeworkId, { updatedAt: Date.now() });
    }

    try {
      const settings = await getOrInitSettings();
      const reply = await askHomeworkTutor(
        settings,
        course.name,
        session,
        messages,
        content,
        attached
      );
      await db.chatMessages.add({
        id: crypto.randomUUID(),
        parentId: homeworkId,
        role: 'assistant',
        content: reply,
        createdAt: Date.now(),
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '作业辅导请求失败');
    } finally {
      setSending(false);
    }
  }

  async function handleExtractPattern() {
    if (!session || !course || messages.length === 0) {
      setErrorMsg('请先上传作业题并至少进行一轮 AI 辅导，再提炼题型与解题方法。');
      return;
    }
    setExtracting(true);
    setErrorMsg('');
    try {
      const settings = await getOrInitSettings();
      const extracted = await extractMethodPatternFromHomework(
        settings,
        course.name,
        session,
        messages
      );
      setPatternDraft({
        patternName: extracted.patternName,
        recognitionCues: extracted.recognitionCues,
        stepByStepMethod: extracted.stepByStepMethod,
        commonPitfalls: extracted.commonPitfalls,
        exampleSummary: extracted.exampleSummary,
        tagsText: extracted.tags.join(', '),
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '题型提炼失败');
    } finally {
      setExtracting(false);
    }
  }

  async function handleSavePattern(e: React.FormEvent) {
    e.preventDefault();
    if (!patternDraft) return;
    const now = Date.now();
    const record: MethodPattern = {
      id: crypto.randomUUID(),
      courseId,
      sourceHomeworkId: homeworkId,
      patternName: patternDraft.patternName.trim() || '未命名题型',
      recognitionCues: patternDraft.recognitionCues.trim(),
      stepByStepMethod: patternDraft.stepByStepMethod.trim(),
      commonPitfalls: patternDraft.commonPitfalls.trim(),
      exampleSummary: patternDraft.exampleSummary.trim(),
      tags: patternDraft.tagsText
        .split(/[,，、\s]+/)
        .map((t) => t.trim())
        .filter(Boolean),
      createdAt: now,
      updatedAt: now,
    };
    await db.methodPatterns.add(record);
    setPatternDraft(null);
    setToast('已保存到本课程「题型与方法库」');
    setTimeout(() => setToast(''), 2500);
    onPatternSaved();
  }

  if (!session || !course) {
    return <div className="card muted">加载作业辅导中...</div>;
  }

  return (
    <div className="col" style={{ gap: 12 }}>
      <div className="card col" style={{ gap: 8 }}>
        <div className="row">
          <input
            className="input"
            value={titleDraft}
            onChange={(e) => setTitleDraft(e.target.value)}
            onBlur={() =>
              void db.homeworkSessions.update(homeworkId, {
                title: titleDraft.trim() || '作业答疑',
                updatedAt: Date.now(),
              })
            }
          />
          <button
            className="btn btn-soft"
            style={{ flexShrink: 0 }}
            disabled={extracting || messages.length === 0}
            onClick={handleExtractPattern}
          >
            <Lightbulb size={16} />
            {extracting ? '提炼中...' : '提炼题型入库'}
          </button>
        </div>
        <span className="muted" style={{ fontSize: 12 }}>
          拍照上传课后题或自己的草稿，AI 会按“思路提示 → 知识点 → 分步推导 → 易错点”辅导你；弄懂后点右侧「提炼题型入库」自动沉淀解题套路。
        </span>
      </div>

      {toast && (
        <div className="pill pill-success" style={{ alignSelf: 'center' }}>
          {toast}
        </div>
      )}

      {errorMsg && (
        <div
          className="card"
          style={{
            background: 'var(--danger-soft)',
            borderColor: '#fecaca',
            color: '#991b1b',
            fontSize: 13,
          }}
        >
          {errorMsg}
        </div>
      )}

      <div className="col" style={{ gap: 10, minHeight: 240 }}>
        {messages.length === 0 ? (
          <div className="card col" style={{ textAlign: 'center', padding: 26, gap: 10 }}>
            <Sparkles size={30} style={{ margin: '0 auto', color: 'var(--primary)' }} />
            <div style={{ fontWeight: 700 }}>上传你的课后作业题目开始辅导</div>
            <div className="muted">
              支持拍题目图片 + 输入你卡在哪一步（例如：“第 2 小问积分换元不会设”）。
            </div>
          </div>
        ) : (
          messages.map((m) => (
            <div key={m.id} className={`chat-bubble ${m.role}`}>
              {m.attachments && m.attachments.length > 0 && (
                <div className="row" style={{ flexWrap: 'wrap', marginBottom: 6 }}>
                  {m.attachments.map((img) => (
                    <img
                      key={img.id}
                      src={img.compressedDataUrl}
                      alt={img.name}
                      style={{
                        width: 88,
                        height: 88,
                        objectFit: 'cover',
                        borderRadius: 8,
                      }}
                    />
                  ))}
                </div>
              )}
              {m.role === 'assistant' ? (
                <MarkdownView content={m.content} />
              ) : (
                <div style={{ whiteSpace: 'pre-wrap' }}>{m.content}</div>
              )}
            </div>
          ))
        )}
      </div>

      {messages.length > 0 && (
        <div className="row" style={{ flexWrap: 'wrap' }}>
          {[
            '这一步为什么能这样变形？再讲细一点',
            '还有没有更简单的秒杀做法？',
            '出一道同类型题让我巩固一下',
          ].map((tip) => (
            <button
              key={tip}
              className="btn btn-soft btn-sm"
              disabled={sending}
              onClick={() => void handleSend(tip)}
            >
              {tip}
            </button>
          ))}
        </div>
      )}

      <div className="card col" style={{ gap: 8 }}>
        {pendingImages.length > 0 && (
          <div className="row" style={{ flexWrap: 'wrap' }}>
            {pendingImages.map((img) => (
              <div key={img.id} style={{ position: 'relative' }}>
                <img
                  src={img.compressedDataUrl}
                  alt={img.name}
                  style={{ width: 64, height: 64, objectFit: 'cover', borderRadius: 8 }}
                />
                <button
                  type="button"
                  className="thumb-remove"
                  onClick={() =>
                    setPendingImages((prev) => prev.filter((x) => x.id !== img.id))
                  }
                >
                  <X size={10} />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="row">
          <label className="icon-btn" title="选作业图片或草稿">
            <ImagePlus size={18} />
            <input
              type="file"
              accept="image/*"
              multiple
              hidden
              onChange={handleSelectImages}
            />
          </label>
          <input
            className="input"
            placeholder="输入题目或你的疑问..."
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleSend();
              }
            }}
          />
          <button
            className="btn btn-primary"
            disabled={sending}
            onClick={() => void handleSend()}
          >
            <Send size={15} />
          </button>
        </div>
      </div>

      {patternDraft && (
        <div className="modal-backdrop" onClick={() => setPatternDraft(null)}>
          <form
            className="modal-sheet"
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSavePattern}
          >
            <div className="space-between">
              <h3 style={{ margin: 0 }}>确认保存到「题型与方法库」</h3>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setPatternDraft(null)}
              >
                取消
              </button>
            </div>

            <div>
              <label className="field-label">题型名称</label>
              <input
                className="input"
                value={patternDraft.patternName}
                onChange={(e) =>
                  setPatternDraft({ ...patternDraft, patternName: e.target.value })
                }
                required
              />
            </div>

            <div>
              <label className="field-label">题目识别特征</label>
              <textarea
                className="textarea"
                value={patternDraft.recognitionCues}
                onChange={(e) =>
                  setPatternDraft({ ...patternDraft, recognitionCues: e.target.value })
                }
              />
            </div>

            <div>
              <label className="field-label">通用解题步骤（支持 Markdown + LaTeX）</label>
              <textarea
                className="textarea"
                style={{ minHeight: 110 }}
                value={patternDraft.stepByStepMethod}
                onChange={(e) =>
                  setPatternDraft({ ...patternDraft, stepByStepMethod: e.target.value })
                }
              />
            </div>

            <div>
              <label className="field-label">易错坑点</label>
              <textarea
                className="textarea"
                value={patternDraft.commonPitfalls}
                onChange={(e) =>
                  setPatternDraft({ ...patternDraft, commonPitfalls: e.target.value })
                }
              />
            </div>

            <div>
              <label className="field-label">标签（逗号分隔）</label>
              <input
                className="input"
                value={patternDraft.tagsText}
                onChange={(e) =>
                  setPatternDraft({ ...patternDraft, tagsText: e.target.value })
                }
              />
            </div>

            <button type="submit" className="btn btn-primary">
              保存到课程题型库
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
