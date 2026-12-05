import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  BookOpen,
  Check,
  Download,
  Edit3,
  FileAudio,
  ImagePlus,
  MessageSquare,
  Printer,
  RotateCw,
  Send,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import { MarkdownView } from '../components/MarkdownView';
import { db, getOrInitSettings } from '../db/database';
import {
  askLessonTutor,
  generateLessonReviewItems,
  generateStructuredLessonNote,
} from '../services/ai/pipeline';
import type { ChatMessage, MediaAttachment, ReviewItem } from '../types/models';
import { exportMarkdownFile, printNoteAsPdf } from '../utils/export';
import {
  formatBytes,
  prepareSelectedMedia,
  type SelectedMediaItem,
} from '../utils/media';

interface LessonWorkspacePageProps {
  courseId: string;
  lessonId: string;
}

type WorkspaceTab = 'notes' | 'tutor' | 'review';

export function LessonWorkspacePage({
  courseId,
  lessonId,
}: LessonWorkspacePageProps) {
  const [tab, setTab] = useState<WorkspaceTab>('notes');
  const [titleDraft, setTitleDraft] = useState('');
  const [dateDraft, setDateDraft] = useState('');
  const [memoDraft, setMemoDraft] = useState('');
  const [noteEditMode, setNoteEditMode] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  const [showRawSummary, setShowRawSummary] = useState(false);

  const [pendingAttachments, setPendingAttachments] = useState<MediaAttachment[]>([]);
  const rawFilesRef = useRef<Map<string, File>>(new Map());

  const [generating, setGenerating] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [errorBanner, setErrorBanner] = useState('');
  const [toast, setToast] = useState('');

  // 助教对话状态
  const [questionText, setQuestionText] = useState('');
  const [chatImages, setChatImages] = useState<MediaAttachment[]>([]);
  const [chatLoading, setChatLoading] = useState(false);

  // 复习测试状态
  const [reviewLoading, setReviewLoading] = useState(false);
  const [selectedChoice, setSelectedChoice] = useState<Record<string, string>>({});
  const [revealedAnswer, setRevealedAnswer] = useState<Record<string, boolean>>({});
  const [flippedCard, setFlippedCard] = useState<Record<string, boolean>>({});

  const course = useLiveQuery(() => db.courses.get(courseId), [courseId]);
  const lesson = useLiveQuery(() => db.lessons.get(lessonId), [lessonId]);
  const messages =
    useLiveQuery(
      () => db.chatMessages.where('parentId').equals(lessonId).sortBy('createdAt'),
      [lessonId]
    ) ?? [];
  const reviewItems =
    useLiveQuery(
      () => db.reviewItems.where('lessonId').equals(lessonId).toArray(),
      [lessonId]
    ) ?? [];

  useEffect(() => {
    if (!lesson) return;
    setTitleDraft(lesson.title);
    setDateDraft(lesson.lectureDate);
    setMemoDraft(lesson.userMemo);
    setNoteDraft(lesson.structuredNote);
    setPendingAttachments(lesson.attachments);
  }, [lesson?.id]);

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(''), 2800);
  }

  async function handleSelectFiles(e: React.ChangeEvent<HTMLInputElement>) {
    if (!e.target.files || e.target.files.length === 0) return;
    const prepared: SelectedMediaItem[] = await prepareSelectedMedia(e.target.files);
    for (const item of prepared) {
      rawFilesRef.current.set(item.attachment.id, item.rawFile);
    }
    const next = [...pendingAttachments, ...prepared.map((p) => p.attachment)];
    setPendingAttachments(next);
    await db.lessons.update(lessonId, {
      attachments: next,
      updatedAt: Date.now(),
    });
    e.target.value = '';
  }

  async function handleRemoveAttachment(id: string) {
    rawFilesRef.current.delete(id);
    const next = pendingAttachments.filter((a) => a.id !== id);
    setPendingAttachments(next);
    await db.lessons.update(lessonId, {
      attachments: next,
      updatedAt: Date.now(),
    });
  }

  async function handleSaveMeta() {
    await db.lessons.update(lessonId, {
      title: titleDraft.trim() || '未命名课时',
      lectureDate: dateDraft,
      userMemo: memoDraft,
      updatedAt: Date.now(),
    });
    showToast('课时信息已保存');
  }

  async function handleGenerateNotes() {
    if (!lesson || !course) return;
    setErrorBanner('');
    setGenerating(true);
    setProgressText('正在读取模型配置...');

    try {
      const settings = await getOrInitSettings();

      // 轻量存档：音视频文件仅保留名称元信息用于本次上传，不持久化大文件二进制
      const result = await generateStructuredLessonNote(
        settings,
        course.name,
        titleDraft.trim() || lesson.title,
        dateDraft || lesson.lectureDate,
        pendingAttachments,
        rawFilesRef.current,
        memoDraft,
        (msg) => setProgressText(msg)
      );

      // 整理完成后只把图片压缩图和音视频元信息保留在轻量记录中
      const lightweightAttachments = pendingAttachments.map((a) =>
        a.kind === 'image'
          ? a
          : { ...a, name: `${a.name}（已整理，未占用本地空间）` }
      );
      rawFilesRef.current.clear();

      await db.lessons.update(lessonId, {
        title: titleDraft.trim() || lesson.title,
        lectureDate: dateDraft || lesson.lectureDate,
        userMemo: memoDraft,
        attachments: lightweightAttachments,
        transcriptSummary: result.transcriptSummary,
        structuredNote: result.structuredNote,
        status: 'ready',
        errorMessage: undefined,
        updatedAt: Date.now(),
      });
      await db.courses.update(courseId, { updatedAt: Date.now() });

      setPendingAttachments(lightweightAttachments);
      setNoteDraft(result.structuredNote);
      showToast('结构化课堂笔记已生成！');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '生成笔记失败';
      setErrorBanner(msg);
      await db.lessons.update(lessonId, {
        status: 'error',
        errorMessage: msg,
        updatedAt: Date.now(),
      });
    } finally {
      setGenerating(false);
      setProgressText('');
    }
  }

  async function handleSaveEditedNote() {
    await db.lessons.update(lessonId, {
      structuredNote: noteDraft,
      status: 'ready',
      updatedAt: Date.now(),
    });
    setNoteEditMode(false);
    showToast('笔记修改已保存');
  }

  async function handleExportMd() {
    if (!lesson || !course) return;
    const content = `# 《${course.name}》 - ${lesson.title}\n日期：${lesson.lectureDate}\n\n${lesson.structuredNote}`;
    const msg = await exportMarkdownFile(`${course.name}-${lesson.title}`, content);
    showToast(msg);
  }

  async function handleSelectChatImage(e: React.ChangeEvent<HTMLInputElement>) {
    if (!e.target.files || e.target.files.length === 0) return;
    const prepared = await prepareSelectedMedia(e.target.files);
    setChatImages((prev) => [
      ...prev,
      ...prepared.filter((p) => p.attachment.kind === 'image').map((p) => p.attachment),
    ]);
    e.target.value = '';
  }

  async function handleSendQuestion(presetText?: string) {
    const q = (presetText ?? questionText).trim();
    if ((!q && chatImages.length === 0) || !lesson || !course) return;
    setChatLoading(true);
    setErrorBanner('');

    const userMsg: ChatMessage = {
      id: crypto.randomUUID(),
      parentId: lessonId,
      role: 'user',
      content: q || '请看我上传的图片并帮我讲解',
      attachments: chatImages,
      createdAt: Date.now(),
    };
    await db.chatMessages.add(userMsg);
    setQuestionText('');
    const sentImages = [...chatImages];
    setChatImages([]);

    try {
      const settings = await getOrInitSettings();
      const reply = await askLessonTutor(
        settings,
        course.name,
        lesson,
        messages,
        userMsg.content,
        sentImages
      );
      await db.chatMessages.add({
        id: crypto.randomUUID(),
        parentId: lessonId,
        role: 'assistant',
        content: reply,
        createdAt: Date.now(),
      });
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : '助教回复失败');
    } finally {
      setChatLoading(false);
    }
  }

  async function handleGenerateReview() {
    if (!lesson || !course) return;
    if (!lesson.structuredNote.trim()) {
      setErrorBanner('请先生成或填写本节课的结构化笔记，再生成复习自测题。');
      return;
    }
    setReviewLoading(true);
    setErrorBanner('');
    try {
      const settings = await getOrInitSettings();
      const items = await generateLessonReviewItems(settings, course.name, lesson);
      const now = Date.now();
      const rows: ReviewItem[] = items.map((item) => ({
        id: crypto.randomUUID(),
        lessonId,
        courseId,
        kind: item.kind,
        question: item.question,
        options: item.options,
        answer: item.answer,
        explanation: item.explanation,
        mastered: false,
        createdAt: now,
      }));
      await db.reviewItems.bulkAdd(rows);
      showToast(`已新增 ${rows.length} 道复习自测题与记忆卡片`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : '出题失败');
    } finally {
      setReviewLoading(false);
    }
  }

  async function toggleMastered(item: ReviewItem) {
    await db.reviewItems.update(item.id, { mastered: !item.mastered });
  }

  if (!lesson || !course) {
    return <div className="card muted">加载课时中...</div>;
  }

  const imageList = pendingAttachments.filter((a) => a.kind === 'image');
  const avList = pendingAttachments.filter((a) => a.kind !== 'image');

  return (
    <div className="col" style={{ gap: 12 }}>
      <div className="tabs no-print">
        <button
          className={`tab-btn ${tab === 'notes' ? 'active' : ''}`}
          onClick={() => setTab('notes')}
        >
          <BookOpen size={14} /> 素材与笔记
        </button>
        <button
          className={`tab-btn ${tab === 'tutor' ? 'active' : ''}`}
          onClick={() => setTab('tutor')}
        >
          <MessageSquare size={14} /> AI 助教 ({messages.length})
        </button>
        <button
          className={`tab-btn ${tab === 'review' ? 'active' : ''}`}
          onClick={() => setTab('review')}
        >
          <Wand2 size={14} /> 复习自测 ({reviewItems.length})
        </button>
      </div>

      {toast && (
        <div className="pill pill-success no-print" style={{ alignSelf: 'center' }}>
          {toast}
        </div>
      )}

      {errorBanner && (
        <div
          className="card no-print"
          style={{
            background: 'var(--danger-soft)',
            borderColor: '#fecaca',
            color: '#991b1b',
            fontSize: 13,
          }}
        >
          {errorBanner}
        </div>
      )}

      {tab === 'notes' && (
        <div className="col" style={{ gap: 12 }}>
          <div className="card col no-print" style={{ gap: 10 }}>
            <div className="row">
              <div style={{ flex: 2 }}>
                <label className="field-label">课时标题</label>
                <input
                  className="input"
                  value={titleDraft}
                  onChange={(e) => setTitleDraft(e.target.value)}
                  onBlur={handleSaveMeta}
                />
              </div>
              <div style={{ flex: 1 }}>
                <label className="field-label">日期</label>
                <input
                  className="input"
                  type="date"
                  value={dateDraft}
                  onChange={(e) => setDateDraft(e.target.value)}
                  onBlur={handleSaveMeta}
                />
              </div>
            </div>

            <div>
              <label className="field-label">上传课堂资料（板书照片 + 录音/录像）</label>
              <div className="row" style={{ flexWrap: 'wrap' }}>
                <label className="btn btn-soft" style={{ flex: 1 }}>
                  <ImagePlus size={16} /> 选板书照片
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    hidden
                    onChange={handleSelectFiles}
                  />
                </label>
                <label className="btn btn-soft" style={{ flex: 1 }}>
                  <FileAudio size={16} /> 选录音/录像
                  <input
                    type="file"
                    accept="audio/*,video/*"
                    multiple
                    hidden
                    onChange={handleSelectFiles}
                  />
                </label>
              </div>
            </div>

            {imageList.length > 0 && (
              <div className="thumb-grid">
                {imageList.map((img) => (
                  <div key={img.id} className="thumb-item">
                    <img src={img.compressedDataUrl} alt={img.name} />
                    <button
                      type="button"
                      className="thumb-remove"
                      onClick={() => handleRemoveAttachment(img.id)}
                    >
                      <X size={12} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {avList.length > 0 && (
              <div className="col" style={{ gap: 6 }}>
                {avList.map((av) => (
                  <div
                    key={av.id}
                    className="space-between"
                    style={{
                      padding: '8px 10px',
                      borderRadius: 10,
                      background: 'var(--surface-muted)',
                      border: '1px solid var(--border)',
                      fontSize: 13,
                    }}
                  >
                    <div className="row" style={{ overflow: 'hidden' }}>
                      <FileAudio size={15} color="var(--primary)" />
                      <span
                        style={{
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {av.name}
                      </span>
                      <span className="muted" style={{ fontSize: 11 }}>
                        ({formatBytes(av.sizeBytes)})
                      </span>
                    </div>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => handleRemoveAttachment(av.id)}
                    >
                      移除
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div>
              <label className="field-label">课堂补充文字 / 重点提醒（选填）</label>
              <textarea
                className="textarea"
                placeholder="比如：老师强调了第3道例题期中必考；或者随手记的几句话..."
                value={memoDraft}
                onChange={(e) => setMemoDraft(e.target.value)}
                onBlur={handleSaveMeta}
              />
            </div>

            <button
              className="btn btn-primary"
              disabled={generating}
              onClick={handleGenerateNotes}
            >
              <Sparkles size={16} />
              {generating
                ? progressText || 'AI 正在整理中...'
                : lesson.structuredNote
                  ? '重新结合素材生成笔记'
                  : '一键 AI 整理结构化笔记'}
            </button>
          </div>

          {/* 笔记展示区 */}
          <div className="card col" style={{ gap: 10 }}>
            <div className="space-between no-print">
              <span style={{ fontWeight: 700, fontSize: 15 }}>结构化课堂笔记</span>
              <div className="row">
                <button
                  className="btn btn-secondary btn-sm"
                  onClick={() => setNoteEditMode(!noteEditMode)}
                >
                  <Edit3 size={13} /> {noteEditMode ? '取消' : '微调'}
                </button>
                {lesson.structuredNote && (
                  <>
                    <button
                      className="btn btn-secondary btn-sm"
                      onClick={handleExportMd}
                    >
                      <Download size={13} /> MD
                    </button>
                    <button
                      className="btn btn-secondary btn-sm"
                      onClick={printNoteAsPdf}
                    >
                      <Printer size={13} /> PDF
                    </button>
                  </>
                )}
              </div>
            </div>

            {noteEditMode ? (
              <div className="col" style={{ gap: 8 }}>
                <textarea
                  className="textarea"
                  style={{ minHeight: 260, fontFamily: 'monospace' }}
                  value={noteDraft}
                  onChange={(e) => setNoteDraft(e.target.value)}
                />
                <button className="btn btn-primary" onClick={handleSaveEditedNote}>
                  保存笔记修改
                </button>
              </div>
            ) : lesson.structuredNote ? (
              <MarkdownView content={lesson.structuredNote} />
            ) : (
              <div className="muted" style={{ textAlign: 'center', padding: 20 }}>
                上传板书图片或课堂录音后点击上方「一键 AI 整理结构化笔记」，生成的内容会清晰展示在这里（支持数学公式）。
              </div>
            )}

            {lesson.transcriptSummary && (
              <div className="no-print" style={{ borderTop: '1px solid var(--border)', paddingTop: 8 }}>
                <button
                  className="btn btn-secondary btn-sm"
                  onClick={() => setShowRawSummary(!showRawSummary)}
                >
                  {showRawSummary ? '收起原始识图/语音摘录' : '查看原始识图/语音摘录'}
                </button>
                {showRawSummary && (
                  <div style={{ marginTop: 8 }}>
                    <MarkdownView content={lesson.transcriptSummary} />
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'tutor' && (
        <div className="col" style={{ gap: 10 }}>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            {[
              '用大白话讲一遍这节课的核心思想',
              '把这节课最容易考的公式和条件列出来',
              '出1个生活中的例子帮我理解难点',
            ].map((tip) => (
              <button
                key={tip}
                className="btn btn-soft btn-sm"
                disabled={chatLoading}
                onClick={() => void handleSendQuestion(tip)}
              >
                {tip}
              </button>
            ))}
          </div>

          <div className="col" style={{ gap: 10, minHeight: 220 }}>
            {messages.length === 0 ? (
              <div className="card muted" style={{ textAlign: 'center', padding: 26 }}>
                针对这节课哪里没听懂？直接发文字或截图追问 AI 助教。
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
                            width: 72,
                            height: 72,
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

          <div className="card col" style={{ gap: 8 }}>
            {chatImages.length > 0 && (
              <div className="row" style={{ flexWrap: 'wrap' }}>
                {chatImages.map((img) => (
                  <div key={img.id} style={{ position: 'relative' }}>
                    <img
                      src={img.compressedDataUrl}
                      alt={img.name}
                      style={{ width: 56, height: 56, objectFit: 'cover', borderRadius: 8 }}
                    />
                    <button
                      type="button"
                      className="thumb-remove"
                      onClick={() =>
                        setChatImages((prev) => prev.filter((x) => x.id !== img.id))
                      }
                    >
                      <X size={10} />
                    </button>
                  </div>
                ))}
              </div>
            )}
            <div className="row">
              <label className="icon-btn" title="上传追问截图">
                <ImagePlus size={18} />
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  hidden
                  onChange={handleSelectChatImage}
                />
              </label>
              <input
                className="input"
                placeholder="输入你对这节课的疑问..."
                value={questionText}
                onChange={(e) => setQuestionText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSendQuestion();
                  }
                }}
              />
              <button
                className="btn btn-primary"
                disabled={chatLoading}
                onClick={() => void handleSendQuestion()}
              >
                <Send size={15} />
              </button>
            </div>
          </div>
        </div>
      )}

      {tab === 'review' && (
        <div className="col" style={{ gap: 10 }}>
          <button
            className="btn btn-primary"
            disabled={reviewLoading}
            onClick={handleGenerateReview}
          >
            <Sparkles size={16} />
            {reviewLoading
              ? '正在根据笔记出题...'
              : 'AI 生成复习自测题与记忆卡片（6 项）'}
          </button>

          {reviewItems.length === 0 ? (
            <div className="card muted" style={{ textAlign: 'center', padding: 26 }}>
              点击上方按钮，AI 会根据这节课笔记生成选择题、简答题和正反面记忆卡片。
            </div>
          ) : (
            reviewItems.map((item, idx) => {
              if (item.kind === 'flashcard') {
                const flipped = Boolean(flippedCard[item.id]);
                return (
                  <div
                    key={item.id}
                    className="flashcard"
                    onClick={() =>
                      setFlippedCard((prev) => ({ ...prev, [item.id]: !flipped }))
                    }
                  >
                    <div className="flashcard-inner">
                      <div className="space-between">
                        <span className="pill pill-primary">
                          记忆卡片 #{idx + 1}（点击翻面）
                        </span>
                        <button
                          type="button"
                          className={`btn btn-sm ${item.mastered ? 'btn-soft' : 'btn-secondary'}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            void toggleMastered(item);
                          }}
                        >
                          <Check size={13} /> {item.mastered ? '已掌握' : '标记掌握'}
                        </button>
                      </div>
                      {!flipped ? (
                        <div style={{ fontWeight: 700, fontSize: 15 }}>
                          <MarkdownView content={item.question} />
                        </div>
                      ) : (
                        <div className="col" style={{ gap: 6 }}>
                          <MarkdownView content={item.answer} />
                          <div className="muted" style={{ fontSize: 12 }}>
                            {item.explanation}
                          </div>
                        </div>
                      )}
                      <div className="row muted" style={{ fontSize: 12 }}>
                        <RotateCw size={12} /> {flipped ? '背面答案' : '正面概念'}
                      </div>
                    </div>
                  </div>
                );
              }

              const picked = selectedChoice[item.id];
              const showAns = Boolean(revealedAnswer[item.id]);
              return (
                <div key={item.id} className="card col" style={{ gap: 8 }}>
                  <div className="space-between">
                    <span className="pill">
                      {item.kind === 'choice' ? '选择题' : '简答/计算题'} #{idx + 1}
                    </span>
                    <button
                      className={`btn btn-sm ${item.mastered ? 'btn-soft' : 'btn-secondary'}`}
                      onClick={() => void toggleMastered(item)}
                    >
                      <Check size={13} /> {item.mastered ? '已掌握' : '标记掌握'}
                    </button>
                  </div>

                  <MarkdownView content={item.question} />

                  {item.kind === 'choice' && item.options && (
                    <div className="col" style={{ gap: 6 }}>
                      {item.options.map((opt) => {
                        const letter = opt.trim().slice(0, 1);
                        const isPicked = picked === letter;
                        return (
                          <button
                            key={opt}
                            type="button"
                            className="btn btn-secondary"
                            style={{
                              justifyContent: 'flex-start',
                              textAlign: 'left',
                              borderColor: isPicked ? 'var(--primary)' : undefined,
                              background: isPicked ? 'var(--primary-soft)' : undefined,
                            }}
                            onClick={() => {
                              setSelectedChoice((p) => ({ ...p, [item.id]: letter }));
                              setRevealedAnswer((p) => ({ ...p, [item.id]: true }));
                            }}
                          >
                            <MarkdownView content={opt} />
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {item.kind !== 'choice' && !showAns && (
                    <button
                      className="btn btn-soft btn-sm"
                      onClick={() =>
                        setRevealedAnswer((p) => ({ ...p, [item.id]: true }))
                      }
                    >
                      查看标准答案与解析
                    </button>
                  )}

                  {showAns && (
                    <div
                      style={{
                        background: 'var(--surface-muted)',
                        borderRadius: 10,
                        padding: 10,
                        fontSize: 13,
                      }}
                    >
                      <div>
                        <strong>参考答案：</strong>
                        <MarkdownView content={item.answer} />
                      </div>
                      <div className="muted" style={{ marginTop: 4 }}>
                        <strong>解析：</strong>
                        <MarkdownView content={item.explanation} />
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
