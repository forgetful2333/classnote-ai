import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  BookOpen,
  FileQuestion,
  Lightbulb,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { db, deleteCourseCascade } from '../db/database';
import type { Course } from '../types/models';

const COURSE_COLORS = [
  '#2563eb',
  '#7c3aed',
  '#059669',
  '#d97706',
  '#dc2626',
  '#0891b2',
];

interface CoursesPageProps {
  onOpenCourse: (courseId: string) => void;
  onOpenLesson: (courseId: string, lessonId: string) => void;
  onOpenSettings: () => void;
  hasApiKey: boolean;
}

export function CoursesPage({
  onOpenCourse,
  onOpenLesson,
  onOpenSettings,
  hasApiKey,
}: CoursesPageProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [semester, setSemester] = useState('大一上学期');
  const [teacher, setTeacher] = useState('');
  const [color, setColor] = useState(COURSE_COLORS[0]);

  const courses = useLiveQuery(() => db.courses.orderBy('updatedAt').reverse().toArray(), []) ?? [];
  const lessons = useLiveQuery(() => db.lessons.toArray(), []) ?? [];
  const homeworks = useLiveQuery(() => db.homeworkSessions.toArray(), []) ?? [];
  const patterns = useLiveQuery(() => db.methodPatterns.toArray(), []) ?? [];

  const statsByCourse = useMemo(() => {
    const map = new Map<string, { lessons: number; homeworks: number; patterns: number }>();
    for (const c of courses) {
      map.set(c.id, { lessons: 0, homeworks: 0, patterns: 0 });
    }
    for (const l of lessons) {
      const s = map.get(l.courseId);
      if (s) s.lessons += 1;
    }
    for (const h of homeworks) {
      const s = map.get(h.courseId);
      if (s) s.homeworks += 1;
    }
    for (const p of patterns) {
      const s = map.get(p.courseId);
      if (s) s.patterns += 1;
    }
    return map;
  }, [courses, lessons, homeworks, patterns]);

  const query = searchQuery.trim().toLowerCase();

  const searchResults = useMemo(() => {
    if (!query) return null;
    const courseMap = new Map(courses.map((c) => [c.id, c]));
    const matchedLessons = lessons
      .filter(
        (l) =>
          l.title.toLowerCase().includes(query) ||
          l.structuredNote.toLowerCase().includes(query) ||
          l.userMemo.toLowerCase().includes(query)
      )
      .slice(0, 12)
      .map((l) => ({
        lesson: l,
        course: courseMap.get(l.courseId),
      }));

    const matchedPatterns = patterns
      .filter(
        (p) =>
          p.patternName.toLowerCase().includes(query) ||
          p.recognitionCues.toLowerCase().includes(query) ||
          p.stepByStepMethod.toLowerCase().includes(query)
      )
      .slice(0, 12)
      .map((p) => ({
        pattern: p,
        course: courseMap.get(p.courseId),
      }));

    return { matchedLessons, matchedPatterns };
  }, [query, courses, lessons, patterns]);

  async function handleCreateCourse(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    const now = Date.now();
    const course: Course = {
      id: crypto.randomUUID(),
      name: name.trim(),
      semester: semester.trim() || '本学期',
      teacher: teacher.trim(),
      color,
      createdAt: now,
      updatedAt: now,
    };
    await db.courses.add(course);
    setName('');
    setTeacher('');
    setShowCreate(false);
    onOpenCourse(course.id);
  }

  async function handleDeleteCourse(e: React.MouseEvent, course: Course) {
    e.stopPropagation();
    const ok = window.confirm(
      `确定删除课程《${course.name}》吗？这会同时清除该课程下的课堂笔记、作业记录和题型方法库。`
    );
    if (!ok) return;
    await deleteCourseCascade(course.id);
  }

  return (
    <div className="col" style={{ gap: 12 }}>
      {!hasApiKey && (
        <div
          className="card"
          style={{
            background: 'linear-gradient(135deg, #eff6ff 0%, #f5f3ff 100%)',
            borderColor: '#bfdbfe',
          }}
        >
          <div className="space-between">
            <div className="col" style={{ gap: 4 }}>
              <div className="row" style={{ fontWeight: 700, fontSize: 14, color: '#1e40af' }}>
                <Sparkles size={16} />
                先配置大模型 API Key 即可使用 AI 整理与辅导
              </div>
              <span className="muted" style={{ fontSize: 12 }}>
                Key 仅保存在你的手机本地，支持 Gemini、DeepSeek、通义千问等。
              </span>
            </div>
            <button className="btn btn-primary btn-sm" onClick={onOpenSettings}>
              去配置
            </button>
          </div>
        </div>
      )}

      <div className="row" style={{ gap: 8 }}>
        <div style={{ position: 'relative', flex: 1 }}>
          <Search
            size={16}
            style={{
              position: 'absolute',
              left: 12,
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--text-muted)',
            }}
          />
          <input
            className="input"
            style={{ paddingLeft: 36 }}
            placeholder="搜索课程、笔记公式或题型方法..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
        <button className="btn btn-primary" onClick={() => setShowCreate(true)}>
          <Plus size={16} />
          新建课程
        </button>
      </div>

      {searchResults ? (
        <div className="col" style={{ gap: 10 }}>
          <div className="muted">
            搜索 “{searchQuery}”：找到 {searchResults.matchedLessons.length} 节笔记、
            {searchResults.matchedPatterns.length} 条题型方法
          </div>

          {searchResults.matchedLessons.map(({ lesson, course }) => (
            <div
              key={lesson.id}
              className="card"
              style={{ cursor: 'pointer' }}
              onClick={() => onOpenLesson(lesson.courseId, lesson.id)}
            >
              <div className="space-between">
                <span className="pill pill-primary">
                  <BookOpen size={12} /> {course?.name ?? '未知课程'}
                </span>
                <span className="muted" style={{ fontSize: 12 }}>
                  {lesson.lectureDate}
                </span>
              </div>
              <div style={{ fontWeight: 700, marginTop: 6 }}>{lesson.title}</div>
            </div>
          ))}

          {searchResults.matchedPatterns.map(({ pattern, course }) => (
            <div
              key={pattern.id}
              className="card"
              style={{ cursor: 'pointer' }}
              onClick={() => onOpenCourse(pattern.courseId)}
            >
              <div className="space-between">
                <span className="pill pill-warning">
                  <Lightbulb size={12} /> 题型方法 · {course?.name ?? '未知课程'}
                </span>
              </div>
              <div style={{ fontWeight: 700, marginTop: 6 }}>{pattern.patternName}</div>
              <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
                {pattern.recognitionCues}
              </div>
            </div>
          ))}

          {searchResults.matchedLessons.length === 0 &&
            searchResults.matchedPatterns.length === 0 && (
              <div className="card muted" style={{ textAlign: 'center', padding: 28 }}>
                没有找到相关笔记或题型，换个关键词试试
              </div>
            )}
        </div>
      ) : courses.length === 0 ? (
        <div className="card col" style={{ textAlign: 'center', padding: 30, gap: 10 }}>
          <BookOpen size={36} style={{ margin: '0 auto', color: 'var(--primary)' }} />
          <div style={{ fontWeight: 700, fontSize: 16 }}>还没有添加课程</div>
          <div className="muted">
            点击右上角「新建课程」（比如《高等数学》《线性代数》《大学英语》），即可上传板书照片、课堂录音和课后作业。
          </div>
          <div>
            <button className="btn btn-primary" onClick={() => setShowCreate(true)}>
              <Plus size={16} /> 添加第一门课程
            </button>
          </div>
        </div>
      ) : (
        <div className="col" style={{ gap: 10 }}>
          {courses.map((course) => {
            const st = statsByCourse.get(course.id) ?? {
              lessons: 0,
              homeworks: 0,
              patterns: 0,
            };
            return (
              <div
                key={course.id}
                className="card"
                style={{
                  cursor: 'pointer',
                  borderLeft: `5px solid ${course.color}`,
                }}
                onClick={() => onOpenCourse(course.id)}
              >
                <div className="space-between">
                  <div>
                    <div style={{ fontSize: 16, fontWeight: 700 }}>{course.name}</div>
                    <div className="muted" style={{ fontSize: 12, marginTop: 2 }}>
                      {course.semester}
                      {course.teacher
                        ? ` · ${course.teacher.endsWith('老师') ? course.teacher : `${course.teacher} 老师`}`
                        : ''}
                    </div>
                  </div>
                  <button
                    className="icon-btn"
                    title="删除课程"
                    onClick={(e) => handleDeleteCourse(e, course)}
                  >
                    <Trash2 size={15} color="var(--text-muted)" />
                  </button>
                </div>

                <div className="row" style={{ marginTop: 10, flexWrap: 'wrap' }}>
                  <span className="pill pill-primary">
                    <BookOpen size={12} /> {st.lessons} 节笔记
                  </span>
                  <span className="pill">
                    <FileQuestion size={12} /> {st.homeworks} 题作业辅导
                  </span>
                  <span className="pill pill-warning">
                    <Lightbulb size={12} /> {st.patterns} 个题型方法
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showCreate && (
        <div className="modal-backdrop" onClick={() => setShowCreate(false)}>
          <form
            className="modal-sheet"
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleCreateCourse}
          >
            <div className="space-between">
              <h3 style={{ margin: 0 }}>新建课程</h3>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setShowCreate(false)}
              >
                取消
              </button>
            </div>

            <div>
              <label className="field-label">课程名称 *</label>
              <input
                className="input"
                placeholder="例如：高等数学（上）"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                autoFocus
              />
            </div>

            <div className="row">
              <div style={{ flex: 1 }}>
                <label className="field-label">学期</label>
                <input
                  className="input"
                  placeholder="大一上学期"
                  value={semester}
                  onChange={(e) => setSemester(e.target.value)}
                />
              </div>
              <div style={{ flex: 1 }}>
                <label className="field-label">任课老师（选填）</label>
                <input
                  className="input"
                  placeholder="张老师"
                  value={teacher}
                  onChange={(e) => setTeacher(e.target.value)}
                />
              </div>
            </div>

            <div>
              <label className="field-label">课程标签色</label>
              <div className="row">
                {COURSE_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setColor(c)}
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 999,
                      border: color === c ? '3px solid #0f172a' : '2px solid #fff',
                      background: c,
                      cursor: 'pointer',
                    }}
                  />
                ))}
              </div>
            </div>

            <button type="submit" className="btn btn-primary" style={{ marginTop: 6 }}>
              创建并进入课程
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
