import {
  gradeAttempt, sampleMock, sampleQuestions, toQuestion, topics,
  type Answers, type Attempt, type AttemptSource, type Catalog, type Result, type Review,
} from '@bangla-mock-prep/domain';
import { auth } from './session';
import { activeDraft, cacheDraft, cachedDraft, cachedReviews, type Draft } from './store';

const base = (process.env.EXPO_PUBLIC_API_URL || 'http://10.0.2.2:3000').replace(/\/$/, '');
const sampleCatalog: Catalog = {
  topics: { bangla: 0, math: 0, english: 0 },
  mocks: [sampleMock],
  activeAttemptId: null,
};
for (const question of sampleQuestions) sampleCatalog.topics[question.topic]++;

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function request<T>(path: string, method = 'GET', body?: object): Promise<T> {
  const result = await auth?.auth.getSession();
  const token = result?.data.session?.access_token;
  if (!token) throw new ApiError(401, 'আবার প্রবেশ করুন।');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), path.endsWith('/mentor') ? 25_000 : 8_000);
  try {
    const response = await fetch(`${base}/api/learner${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body && { 'Content-Type': 'application/json' }) },
      body: body && JSON.stringify(body),
      signal: controller.signal,
    });
    const data = await response.json();
    if (!response.ok) {
      const messages: Record<number, string> = {
        401: 'আবার প্রবেশ করুন।',
        404: 'এই কনটেন্টটি পাওয়া যায়নি।',
        409: 'এই পরীক্ষাটি শেষ হয়েছে।',
        429: 'মেন্টর ব্যবহারের সীমা পূর্ণ হয়েছে। পরের ঘণ্টায় চেষ্টা করুন।',
        502: 'মেন্টরের উত্তর আসেনি। সংরক্ষিত ব্যাখ্যাটি পড়তে পারেন।',
        503: 'সেবাটি এখন চালু নেই। পরে আবার চেষ্টা করুন।',
      };
      throw new ApiError(response.status, messages[response.status] ?? 'আবার চেষ্টা করুন।');
    }
    return data as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(0, 'ইন্টারনেট সংযোগ যাচাই করে আবার চেষ্টা করুন।');
  } finally {
    clearTimeout(timeout);
  }
}

export async function getCatalog(owner: string): Promise<Catalog> {
  const active = await activeDraft(owner);
  if (owner === 'demo') return { ...sampleCatalog, activeAttemptId: active?.attempt.id ?? null };
  try {
    const catalog = await request<Catalog>('');
    return { ...catalog, activeAttemptId: active?.attempt.id ?? catalog.activeAttemptId };
  } catch (error) {
    if (!active) throw error;
    return { topics: { bangla: 0, math: 0, english: 0 }, mocks: [], activeAttemptId: active.attempt.id };
  }
}

function asDraft(attempt: Attempt): Draft {
  return { attempt, pending: {}, offset: attempt.serverTime - Date.now() };
}

let starting: { owner: string; promise: Promise<string> } | undefined;

export function beginAttempt(owner: string, source: AttemptSource) {
  if (starting?.owner === owner) return starting.promise;
  const promise = createAttempt(owner, source).finally(() => {
    if (starting?.promise === promise) starting = undefined;
  });
  starting = { owner, promise };
  return promise;
}

async function createAttempt(owner: string, source: AttemptSource) {
  const active = await activeDraft(owner);
  if (active) return active.attempt.id;
  let attempt: Attempt;
  if (owner === 'demo') {
    const now = Date.now();
    const topic = source.kind === 'practice' ? topics.find(({ id }) => id === source.topic) : undefined;
    attempt = {
      id: `demo-${now}`,
      title: topic ? `${topic.name} অনুশীলন` : sampleMock.title,
      kind: source.kind,
      questions: sampleQuestions.filter((question) => !topic || question.topic === topic.id).map(toQuestion),
      answers: {},
      deadline: source.kind === 'mock' ? now + sampleMock.minutes * 60_000 : null,
      serverTime: now,
      completedAt: null,
    };
  } else {
    attempt = await request<Attempt>('/attempts', 'POST', source);
  }
  await cacheDraft(owner, asDraft(attempt));
  return attempt.id;
}

export async function recoverAttempt(owner: string, id: string) {
  const cached = await cachedDraft(owner, id);
  if (cached) return cached;
  if (owner === 'demo') throw new Error('পরীক্ষাটি পাওয়া যায়নি।');
  const draft = asDraft(await request<Attempt>(`/attempts/${id}`));
  await cacheDraft(owner, draft);
  return draft;
}

export function pushAnswers(id: string, pending: Answers) {
  return request<Attempt>(`/attempts/${id}`, 'PATCH', pending);
}

export async function submitAttempt(owner: string, draft: Draft) {
  const { attempt } = draft;
  let review: Review;
  if (owner === 'demo') {
    const questions = attempt.questions.map(({ id }) => sampleQuestions.find((question) => question.id === id)!);
    review = {
      id: attempt.id,
      title: attempt.title,
      kind: attempt.kind,
      completedAt: Math.min(Date.now(), attempt.deadline ?? Infinity),
      ...gradeAttempt(questions, attempt.answers),
    };
  } else {
    review = await request<Review>(`/attempts/${attempt.id}`, 'POST');
  }
  await cacheDraft(owner, { ...draft, attempt: { ...attempt, completedAt: review.completedAt }, pending: {}, review });
  return review;
}

export async function getReview(owner: string, id: string) {
  const cached = await cachedDraft(owner, id);
  if (cached?.review) return cached.review;
  if (owner === 'demo') throw new Error('ফলাফল পাওয়া যায়নি।');
  const review = await request<Review>(`/attempts/${id}?review`);
  if (cached) await cacheDraft(owner, { ...cached, attempt: { ...cached.attempt, completedAt: review.completedAt }, pending: {}, review });
  return review;
}

export async function getProgress(owner: string): Promise<Result[]> {
  return owner === 'demo' ? cachedReviews(owner) : request<Result[]>('/progress');
}

export function getExplanation(attemptId: string, questionId: string, language: 'bangla' | 'banglish') {
  return request<{ explanation: string }>(`/attempts/${attemptId}/mentor`, 'POST', { questionId, language });
}
