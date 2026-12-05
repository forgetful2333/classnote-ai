import Dexie, { type Table } from 'dexie';
import type {
  AppSettings,
  ChatMessage,
  Course,
  HomeworkSession,
  Lesson,
  MethodPattern,
  ReviewItem,
} from '../types/models';

export class ClassNoteDatabase extends Dexie {
  courses!: Table<Course, string>;
  lessons!: Table<Lesson, string>;
  chatMessages!: Table<ChatMessage, string>;
  reviewItems!: Table<ReviewItem, string>;
  homeworkSessions!: Table<HomeworkSession, string>;
  methodPatterns!: Table<MethodPattern, string>;
  settings!: Table<AppSettings, string>;

  constructor() {
    super('ClassNoteAIDB');
    this.version(1).stores({
      courses: 'id, name, updatedAt',
      lessons: 'id, courseId, lectureDate, updatedAt',
      chatMessages: 'id, parentId, createdAt',
      reviewItems: 'id, lessonId, courseId, kind, mastered',
      homeworkSessions: 'id, courseId, updatedAt',
      methodPatterns: 'id, courseId, sourceHomeworkId, updatedAt',
      settings: 'id',
    });
  }
}

export const db = new ClassNoteDatabase();

export const DEFAULT_SETTINGS: AppSettings = {
  id: 'default',
  useSingleModel: true,
  multimodalModel: {
    provider: 'gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    apiKey: '',
    modelName: 'gemini-2.5-flash',
  },
  reasoningModel: {
    provider: 'gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    apiKey: '',
    modelName: 'gemini-2.5-pro',
  },
  whisperFallback: {
    enabled: false,
    baseUrl: 'https://api.openai.com/v1',
    apiKey: '',
    modelName: 'whisper-1',
  },
  updatedAt: Date.now(),
};

export async function getOrInitSettings(): Promise<AppSettings> {
  const existing = await db.settings.get('default');
  if (existing) {
    return existing;
  }
  await db.settings.put(DEFAULT_SETTINGS);
  return DEFAULT_SETTINGS;
}

export async function deleteCourseCascade(courseId: string): Promise<void> {
  await db.transaction(
    'rw',
    [
      db.courses,
      db.lessons,
      db.chatMessages,
      db.reviewItems,
      db.homeworkSessions,
      db.methodPatterns,
    ],
    async () => {
      const lessons = await db.lessons.where('courseId').equals(courseId).toArray();
      const homeworks = await db.homeworkSessions
        .where('courseId')
        .equals(courseId)
        .toArray();
      const parentIds = [
        ...lessons.map((l) => l.id),
        ...homeworks.map((h) => h.id),
      ];
      if (parentIds.length > 0) {
        await db.chatMessages.where('parentId').anyOf(parentIds).delete();
      }
      await db.reviewItems.where('courseId').equals(courseId).delete();
      await db.lessons.where('courseId').equals(courseId).delete();
      await db.homeworkSessions.where('courseId').equals(courseId).delete();
      await db.methodPatterns.where('courseId').equals(courseId).delete();
      await db.courses.delete(courseId);
    }
  );
}

export async function deleteLessonCascade(lessonId: string): Promise<void> {
  await db.transaction(
    'rw',
    [db.lessons, db.chatMessages, db.reviewItems],
    async () => {
      await db.chatMessages.where('parentId').equals(lessonId).delete();
      await db.reviewItems.where('lessonId').equals(lessonId).delete();
      await db.lessons.delete(lessonId);
    }
  );
}

export async function deleteHomeworkCascade(homeworkId: string): Promise<void> {
  await db.transaction('rw', [db.homeworkSessions, db.chatMessages], async () => {
    await db.chatMessages.where('parentId').equals(homeworkId).delete();
    await db.homeworkSessions.delete(homeworkId);
  });
}
