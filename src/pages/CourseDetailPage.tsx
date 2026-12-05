import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  BookOpen,
  Calendar,
  Download,
  FileQuestion,
  Lightbulb,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { MarkdownView } from '../components/MarkdownView';
import {
  db,
  deleteHomeworkCascade,
  deleteLessonCascade,
} from '../db/database';
import type { Course, HomeworkSession, Lesson, MethodPattern } from '../types/models';
import { exportMarkdownFile } from '../utils/export';

interface CourseDetailPageProps {
  courseId: string;
  onOpenLesson: (lessonId: string) => void;
  onOpenHomework: (homeworkId: string) => void;
}

type CourseTab = 'lessons' | 'homework' | 'patterns';

export function CourseDetailPage({
  courseId,
  onOpenLesson,
  onOpenHomework,
}: CourseDetailPageProps) {
  const [activeTab, setActiveTab] = useState<CourseTab>('lessons');
  const [patternSearch, setPatternSearch] = useState('');
  const [expandedPatternId, setExpandedPatternId] = useState<string | null>(null);
  const [exportMsg, setExportMsg] = useState('');

  const course = useLiveQuery(() => db.courses.get(courseId), [courseId]);
  const lessons =
    useLiveQuery(
      () => db.lessons.where('courseId').equals(courseId).reverse().sortBy('lectureDate'),
      [courseId]
    ) ?? [];
  const homeworks =
    useLiveQuery(
      () =>
        db.homeworkSessions
          .where('courseId')
          .equals(courseId)
          .reverse()
          .sortBy('updatedAt'),
      [courseId]
    ) ?? [];
  const patterns =
    useLiveQuery(
      () =>
        db.methodPatterns
          .where('courseId')
          .equals(courseId)
          .reverse()
          .sortBy('updatedAt'),
      [courseId]
    ) ?? [];

  const filteredPatterns = useMemo(() => {
    const q = patternSearch.trim().toLowerCase();
    if (!q) return patterns;
    return patterns.filter(
      (p) =>
        p.patternName.toLowerCase().includes(q) ||
        p.recognitionCues.toLowerCase().includes(q) ||
        p.stepByStepMethod.toLowerCase().includes(q) ||
        p.tags.some((t) => t.toLowerCase().includes(q))
    );
  }, [patterns, patternSearch]);

  async function handleNewLesson() {
    const now = Date.now();
    const today = new Date().toISOString().slice(0, 10);
    const lesson: Lesson = {
      id: crypto.randomUUID(),
      courseId,
      title: `第 ${lessons.length + 1} 讲 · ${today}`,
      lectureDate: today,
      userMemo: '',
      attachments: [],
      transcriptSummary: '',
      structuredNote: '',
      status: 'draft',
      createdAt: now,
      updatedAt: now,
    };
    await db.lessons.add(lesson);
    await db.courses.update(courseId, { updatedAt: now });
    onOpenLesson(lesson.id);
  }

  async function handleNewHomework() {
    const now = Date.now();
    const session: HomeworkSession = {
      id: crypto.randomUUID(),
      courseId,
      title: `作业答疑 #${homeworks.length + 1}`,
      questionSummary: '',
      attachments: [],
      createdAt: now,
      updatedAt: now,
    };
    await db.homeworkSessions.add(session);
    await db.courses.update(courseId, { updatedAt: now });
    onOpenHomework(session.id);
  }

  async function handleDeleteLesson(e: React.MouseEvent, l: Lesson) {
    e.stopPropagation();
    if (!window.confirm(`确定删除课时「${l.title}」吗？`)) return;
    await deleteLessonCascade(l.id);
  }

  async function handleDeleteHomework(e: React.MouseEvent, h: HomeworkSession) {
    e.stopPropagation();
    if (!window.confirm(`确定删除作业辅导「${h.title}」吗？`)) return;
    await deleteHomeworkCascade(h.id);
  }

  async function handleDeletePattern(p: MethodPattern) {
    if (!window.confirm(`确定删除题型方法「${p.patternName}」吗？`)) return;
    await db.methodPatterns.delete(p.id);
  }

  async function handleExportPatterns(courseObj: Course) {
    if (patterns.length === 0) return;
    const md = [
      `# 《${courseObj.name}》题型与解题方法库`,
      '',
      ...patterns.map(
        (p, i) => `## ${i + 1}. ${p.patternName}
- **标签**：${p.tags.join('、') || '无'}
- **识别特征**：${p.recognitionCues}

### 通用解题步骤
${p.stepByStepMethod}

### 易错坑点
${p.commonPitfalls}

### 例题摘要
${p.exampleSummary}
`
      ),
    ].join('\n---\n\n');
    const msg = await exportMarkdownFile(`${courseObj.name}-题型方法库`, md);
    setExportMsg(msg);
    setTimeout(() => setExportMsg(''), 3000);
  }

  if (!course) {
    return <div className="card muted">未找到课程信息</div>;
  }

  return (
    <div className="col" style={{ gap: 12 }}>
      <div className="card" style={{ borderLeft: `5px solid ${course.color}` }}>
        <div style={{ fontSize: 18, fontWeight: 700 }}>{course.name}</div>
        <div className="muted" style={{ fontSize: 12, marginTop: 3 }}>
          {course.semester}
          {course.teacher
            ? ` · ${course.teacher.endsWith('老师') ? course.teacher : `${course.teacher} 老师`}`
            : ''}
        </div>
      </div>

      <div className="tabs">
        <button
          className={`tab-btn ${activeTab === 'lessons' ? 'active' : ''}`}
          onClick={() => setActiveTab('lessons')}
        >
          <BookOpen size={14} /> 课堂笔记 ({lessons.length})
        </button>
        <button
          className={`tab-btn ${activeTab === 'homework' ? 'active' : ''}`}
          onClick={() => setActiveTab('homework')}
        >
          <FileQuestion size={14} /> 作业辅导 ({homeworks.length})
        </button>
        <button
          className={`tab-btn ${activeTab === 'patterns' ? 'active' : ''}`}
          onClick={() => setActiveTab('patterns')}
        >
          <Lightbulb size={14} /> 题型库 ({patterns.length})
        </button>
      </div>

      {activeTab === 'lessons' && (
        <div className="col" style={{ gap: 10 }}>
          <button className="btn btn-primary" onClick={handleNewLesson}>
            <Plus size={16} /> 新建一节课（上传板书 / 录音整理）
          </button>

          {lessons.length === 0 ? (
            <div className="card muted" style={{ textAlign: 'center', padding: 26 }}>
              还没有课堂笔记，点击上方按钮上传板书照片或课堂录音即可生成。
            </div>
          ) : (
            lessons.map((l) => (
              <div
                key={l.id}
                className="card"
                style={{ cursor: 'pointer' }}
                onClick={() => onOpenLesson(l.id)}
              >
                <div className="space-between">
                  <div style={{ fontWeight: 700, fontSize: 15 }}>{l.title}</div>
                  <button
                    className="icon-btn"
                    title="删除"
                    onClick={(e) => handleDeleteLesson(e, l)}
                  >
                    <Trash2 size={14} color="var(--text-muted)" />
                  </button>
                </div>
                <div className="row" style={{ marginTop: 8, flexWrap: 'wrap' }}>
                  <span className="pill">
                    <Calendar size={11} /> {l.lectureDate}
                  </span>
                  {l.status === 'ready' && (
                    <span className="pill pill-success">已生成笔记</span>
                  )}
                  {l.status === 'draft' && <span className="pill">待整理</span>}
                  {l.status === 'error' && (
                    <span className="pill pill-danger">上次失败</span>
                  )}
                  {l.attachments.length > 0 && (
                    <span className="pill">{l.attachments.length} 个素材</span>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {activeTab === 'homework' && (
        <div className="col" style={{ gap: 10 }}>
          <button className="btn btn-primary" onClick={handleNewHomework}>
            <Plus size={16} /> 上传课后作业提问（AI 分步辅导）
          </button>

          {homeworks.length === 0 ? (
            <div className="card muted" style={{ textAlign: 'center', padding: 26 }}>
              遇到不会做的课后题？点击上方按钮拍照或输入题干，AI 会一步步带你理清思路，还能把解题套路存进「题型库」。
            </div>
          ) : (
            homeworks.map((h) => (
              <div
                key={h.id}
                className="card"
                style={{ cursor: 'pointer' }}
                onClick={() => onOpenHomework(h.id)}
              >
                <div className="space-between">
                  <div style={{ fontWeight: 700 }}>{h.title}</div>
                  <button
                    className="icon-btn"
                    title="删除"
                    onClick={(e) => handleDeleteHomework(e, h)}
                  >
                    <Trash2 size={14} color="var(--text-muted)" />
                  </button>
                </div>
                {h.questionSummary && (
                  <div
                    className="muted"
                    style={{
                      fontSize: 12,
                      marginTop: 6,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {h.questionSummary}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {activeTab === 'patterns' && (
        <div className="col" style={{ gap: 10 }}>
          <div className="row">
            <div style={{ position: 'relative', flex: 1 }}>
              <Search
                size={15}
                style={{
                  position: 'absolute',
                  left: 11,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--text-muted)',
                }}
              />
              <input
                className="input"
                style={{ paddingLeft: 34 }}
                placeholder="筛选题型名称、特征或标签..."
                value={patternSearch}
                onChange={(e) => setPatternSearch(e.target.value)}
              />
            </div>
            {patterns.length > 0 && (
              <button
                className="btn btn-soft"
                onClick={() => handleExportPatterns(course)}
              >
                <Download size={15} /> 导出
              </button>
            )}
          </div>

          {exportMsg && (
            <div className="pill pill-success" style={{ alignSelf: 'center' }}>
              {exportMsg}
            </div>
          )}

          {filteredPatterns.length === 0 ? (
            <div className="card muted" style={{ textAlign: 'center', padding: 26 }}>
              暂无题型记录。在「作业辅导」里问完题后，点击「提炼题型入库」，就会自动沉淀到这里。
            </div>
          ) : (
            filteredPatterns.map((p) => {
              const expanded = expandedPatternId === p.id;
              return (
                <div key={p.id} className="card col" style={{ gap: 8 }}>
                  <div
                    className="space-between"
                    style={{ cursor: 'pointer' }}
                    onClick={() =>
                      setExpandedPatternId(expanded ? null : p.id)
                    }
                  >
                    <div className="col" style={{ gap: 4, flex: 1 }}>
                      <div style={{ fontWeight: 700, fontSize: 15 }}>
                        {p.patternName}
                      </div>
                      <div className="row" style={{ flexWrap: 'wrap' }}>
                        {p.tags.map((t) => (
                          <span key={t} className="pill pill-warning">
                            {t}
                          </span>
                        ))}
                      </div>
                    </div>
                    <button
                      className="icon-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleDeletePattern(p);
                      }}
                    >
                      <Trash2 size={14} color="var(--text-muted)" />
                    </button>
                  </div>

                  <div className="muted" style={{ fontSize: 13 }}>
                    <strong>识别特征：</strong>
                    {p.recognitionCues}
                  </div>

                  {expanded && (
                    <div
                      className="col"
                      style={{
                        borderTop: '1px solid var(--border)',
                        paddingTop: 10,
                        gap: 8,
                      }}
                    >
                      <div>
                        <strong style={{ fontSize: 13 }}>通用解题步骤：</strong>
                        <MarkdownView content={p.stepByStepMethod} />
                      </div>
                      <div
                        style={{
                          background: 'var(--warning-soft)',
                          padding: 10,
                          borderRadius: 10,
                          fontSize: 13,
                        }}
                      >
                        <strong>易错坑点：</strong>
                        <MarkdownView content={p.commonPitfalls} />
                      </div>
                      {p.exampleSummary && (
                        <div className="muted" style={{ fontSize: 12 }}>
                          <strong>关联例题：</strong>
                          {p.exampleSummary}
                        </div>
                      )}
                    </div>
                  )}

                  <button
                    className="btn btn-secondary btn-sm"
                    onClick={() =>
                      setExpandedPatternId(expanded ? null : p.id)
                    }
                  >
                    {expanded ? '收起解题步骤' : '展开解题步骤与易错点'}
                  </button>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
