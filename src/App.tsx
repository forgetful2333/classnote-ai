import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowLeft, BookOpen, GraduationCap, Settings } from 'lucide-react';
import { db, getOrInitSettings } from './db/database';
import { CourseDetailPage } from './pages/CourseDetailPage';
import { CoursesPage } from './pages/CoursesPage';
import { HomeworkTutorPage } from './pages/HomeworkTutorPage';
import { LessonWorkspacePage } from './pages/LessonWorkspacePage';
import { SettingsPage } from './pages/SettingsPage';

type Route =
  | { name: 'courses' }
  | { name: 'settings' }
  | { name: 'course'; courseId: string }
  | { name: 'lesson'; courseId: string; lessonId: string }
  | { name: 'homework'; courseId: string; homeworkId: string };

export function App() {
  const [route, setRoute] = useState<Route>({ name: 'courses' });
  const settings = useLiveQuery(() => db.settings.get('default'), []);

  useEffect(() => {
    void getOrInitSettings();
  }, []);

  const hasApiKey = Boolean(settings?.multimodalModel.apiKey.trim());

  const activeCourse = useLiveQuery(
    () => ('courseId' in route ? db.courses.get(route.courseId) : undefined),
    ['courseId' in route ? route.courseId : '']
  );

  function getTitle(): string {
    switch (route.name) {
      case 'courses':
        return '课记 AI · 我的课程';
      case 'settings':
        return '模型与接口设置';
      case 'course':
        return activeCourse?.name ?? '课程详情';
      case 'lesson':
        return `${activeCourse?.name ?? '课程'} · 课堂工作台`;
      case 'homework':
        return `${activeCourse?.name ?? '课程'} · AI 作业辅导`;
    }
  }

  function handleBack() {
    switch (route.name) {
      case 'course':
      case 'settings':
        setRoute({ name: 'courses' });
        break;
      case 'lesson':
      case 'homework':
        setRoute({ name: 'course', courseId: route.courseId });
        break;
    }
  }

  const showBottomNav = route.name === 'courses' || route.name === 'settings';

  return (
    <div className="app-shell">
      <header className="top-bar">
        {route.name !== 'courses' ? (
          <button className="icon-btn" onClick={handleBack} aria-label="返回">
            <ArrowLeft size={18} />
          </button>
        ) : (
          <div
            style={{
              width: 34,
              height: 34,
              borderRadius: 10,
              background: 'var(--primary)',
              color: '#fff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <GraduationCap size={19} />
          </div>
        )}

        <h1 className="top-bar-title">{getTitle()}</h1>

        {route.name !== 'settings' && (
          <button
            className="icon-btn"
            title="模型设置"
            onClick={() => setRoute({ name: 'settings' })}
          >
            <Settings size={18} />
          </button>
        )}
      </header>

      <main className="page-content">
        {route.name === 'courses' && (
          <CoursesPage
            hasApiKey={hasApiKey}
            onOpenCourse={(courseId) => setRoute({ name: 'course', courseId })}
            onOpenLesson={(courseId, lessonId) =>
              setRoute({ name: 'lesson', courseId, lessonId })
            }
            onOpenSettings={() => setRoute({ name: 'settings' })}
          />
        )}

        {route.name === 'course' && (
          <CourseDetailPage
            courseId={route.courseId}
            onOpenLesson={(lessonId) =>
              setRoute({ name: 'lesson', courseId: route.courseId, lessonId })
            }
            onOpenHomework={(homeworkId) =>
              setRoute({ name: 'homework', courseId: route.courseId, homeworkId })
            }
          />
        )}

        {route.name === 'lesson' && (
          <LessonWorkspacePage
            courseId={route.courseId}
            lessonId={route.lessonId}
          />
        )}

        {route.name === 'homework' && (
          <HomeworkTutorPage
            courseId={route.courseId}
            homeworkId={route.homeworkId}
            onPatternSaved={() => {}}
          />
        )}

        {route.name === 'settings' && <SettingsPage />}
      </main>

      {showBottomNav && (
        <nav className="bottom-nav">
          <button
            className={`nav-item ${route.name === 'courses' ? 'active' : ''}`}
            onClick={() => setRoute({ name: 'courses' })}
          >
            <BookOpen size={19} />
            课程学习
          </button>
          <button
            className={`nav-item ${route.name === 'settings' ? 'active' : ''}`}
            onClick={() => setRoute({ name: 'settings' })}
          >
            <Settings size={19} />
            模型设置
          </button>
        </nav>
      )}
    </div>
  );
}
export default App;
