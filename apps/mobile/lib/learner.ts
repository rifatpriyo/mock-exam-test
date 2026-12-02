import { randomUUID } from 'expo-crypto';
import {
  gradeAttempt, isChoice, sampleMock, sampleQuestions, toQuestion, topics,
  type Answers, type AnswerOperation, type AnswerReceipt, type Attempt, type AttemptSource, type Catalog,
  type MentorReply, type MentorRequest, type Result, type Review,
} from '@bangla-mock-prep/domain';
import { acknowledgeMockChoice, emptyMockReplay, queueMockChoice } from '@bangla-mock-prep/domain/mock-replay';
import { auth } from './session';
import { activeDraft, archiveDraft, cacheDraft, cachedDraft, cachedReviews, type Draft } from './store';

const base = (process.env.EXPO_PUBLIC_API_URL || 'http://10.0.2.2:3000').replace(/\/$/, '');
const sampleCatalog: Catalog = {
  topics: { bangla: 0, math: 0, english: 0, reasoning: 0 },
  mocks: [sampleMock],
  activeAttemptId: null,
};
for (const question of sampleQuestions) sampleCatalog.topics[question.topic]++;

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

function unavailableStatus(status?: number) {
  return status === 0 || status === 502 || status === 503 || status === 504;
}

export function isUnavailable(error: unknown): boolean {
  return error instanceof ApiError && unavailableStatus(error.status);
}

async function request<T>(path: string, method = 'GET', body?: object): Promise<T> {
  const result = await auth?.auth.getSession();
  const session = result?.data.session;
  if (!session) throw unavailableStatus(result?.error?.status) ? offline() : expiredSession();
  const client = auth!;
  const token = session.access_token;
  const user = session.user.id;
  async function send(accessToken: string) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), path.endsWith('/mentor') ? 25_000 : 8_000);
    try {
      return await fetch(`${base}/api/learner${path}`, {
        method,
        headers: { Authorization: `Bearer ${accessToken}`, ...(body && { 'Content-Type': 'application/json' }) },
        body: body && JSON.stringify(body),
        signal: controller.signal,
      });
    } finally { clearTimeout(timeout); }
  }
  try {
    let response = await send(token);
    if (response.status === 401) {
      const current = await client.auth.getSession();
      if (unavailableStatus(current.error?.status)) throw offline();
      if (current.data.session?.user.id !== user) throw expiredSession();
      const renewed = current.data.session.access_token === token ? await client.auth.refreshSession() : current;
      if (unavailableStatus(renewed.error?.status)) throw offline();
      if (renewed.data.session?.user.id !== user) throw expiredSession();
      response = await send(renewed.data.session.access_token);
    }
    if (!response.ok) {
      if (response.status === 401) throw expiredSession();
      const messages: Record<number, string> = {
        400: path === '/account' ? 'বর্তমান পাসওয়ার্ড যাচাই করে আবার চেষ্টা করুন।' : 'তথ্য যাচাই করে আবার চেষ্টা করুন।',
        403: path === '/account' ? 'স্টাফ অ্যাকাউন্টের জন্য সহায়তায় যোগাযোগ করুন।' : 'এই কাজটির অনুমতি নেই।',
        404: 'এই কনটেন্টটি পাওয়া যায়নি।',
        409: path === '/attempts' ? 'চলমান সেশনটি আগে শেষ করুন।' : 'এই পরীক্ষাটি শেষ হয়েছে।',
        429: 'মেন্টর ব্যবহারের সীমা পূর্ণ হয়েছে। পরের ঘণ্টায় চেষ্টা করুন।',
        502: 'মেন্টরের উত্তর আসেনি। সংরক্ষিত ব্যাখ্যাটি পড়তে পারেন।',
        503: 'সেবাটি এখন চালু নেই। পরে আবার চেষ্টা করুন।',
      };
      throw new ApiError(response.status, messages[response.status] ?? 'আবার চেষ্টা করুন।');
    }
    return await response.json() as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw offline();
  }
}

function expiredSession() {
  return new ApiError(401, 'সেশনের মেয়াদ শেষ হয়েছে। আবার প্রবেশ করুন।');
}

function offline() {
  return new ApiError(0, 'ইন্টারনেট সংযোগ যাচাই করে আবার চেষ্টা করুন।');
}

export async function getCatalog(owner: string): Promise<Catalog & { offline?: true }> {
  const active = await activeDraft(owner);
  if (owner === 'demo') return { ...sampleCatalog, activeAttemptId: active?.attempt.id ?? null, activeAttemptKind: active?.attempt.kind ?? null };
  try {
    const catalog = await request<Catalog>('');
    if (active && active.attempt.id !== catalog.activeAttemptId) {
      try {
        const current = await refreshAttempt(active.attempt.id);
        if (current.completedAt !== null && active.attempt.kind === 'mock' && !catalog.activeAttemptId) {
          return { ...catalog, activeAttemptId: active.attempt.id, activeAttemptKind: active.attempt.kind };
        }
      } catch (error) {
        if (!(error instanceof ApiError) || error.status !== 404) throw error;
      }
      await archiveDraft(owner, active.attempt.id);
    }
    return catalog;
  } catch (error) {
    if (!active || !isUnavailable(error)) throw error;
    return { topics: { bangla: 0, math: 0, english: 0, reasoning: 0 }, mocks: [], activeAttemptId: active.attempt.id, activeAttemptKind: active.attempt.kind, offline: true };
  }
}

function asDraft(attempt: Attempt): Draft {
  return { attempt, pending: {}, offset: attempt.serverTime - Date.now(),
    ...(attempt.kind === 'mock' && { mockReplay: emptyMockReplay() }) };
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
  if (source.kind === 'mock' && owner === 'demo') throw new ApiError(503, 'মক শুরু করতে সার্ভারের সঙ্গে সংযোগ দরকার।');
  const active = await activeDraft(owner);
  if (active) {
    if (source.kind === 'retry') throw new ApiError(409, 'চলমান সেশনটি আগে শেষ করুন।');
    if (source.kind === 'mock' && active.attempt.mockRevisionId !== source.mockId) throw new ApiError(409, 'চলমান সেশনটি আগে শেষ করুন।');
    return active.attempt.id;
  }
  let attempt: Attempt;
  if (owner === 'demo') {
    const now = Date.now();
    const topic = source.kind === 'practice' ? topics.find(({ id }) => id === source.topic) : undefined;
    const retry = source.kind === 'retry' ? await getReview(owner, source.attemptId) : null;
    if (retry && !retry.mistakes.length) throw new Error('আবার অনুশীলনের মতো কোনো ভুল প্রশ্ন নেই।');
    attempt = {
      id: `demo-${now}`,
      title: retry ? 'ভুল প্রশ্নের অনুশীলন' : topic ? `${topic.name} অনুশীলন` : sampleMock.title,
      kind: source.kind === 'mock' ? 'mock' : 'practice',
      questions: (retry?.mistakes ?? sampleQuestions.filter((question) => !topic || question.topic === topic.id)).map(toQuestion),
      answers: {},
      deadline: null,
      serverTime: now,
      completedAt: null,
    };
  } else {
    attempt = await request<Attempt>('/attempts', 'POST', source);
    if (source.kind === 'mock' && (attempt.kind !== 'mock' || attempt.mockRevisionId !== source.mockId || attempt.deadline === null)) {
      throw new ApiError(409, 'চলমান সেশনটি আগে শেষ করুন।');
    }
  }
  await cacheDraft(owner, asDraft(attempt));
  return attempt.id;
}

export async function recoverAttempt(owner: string, id: string) {
  const cached = await cachedDraft(owner, id);
  if (cached?.attempt.kind === 'mock' && !cached.mockReplay && owner !== 'demo') {
    let replay = emptyMockReplay();
    for (const [questionId, choice] of Object.entries(cached.pending)) {
      if (isChoice(choice)) replay = queueMockChoice(replay, cached.attempt, randomUUID(), questionId, choice);
    }
    const upgraded = { ...cached, pending: {}, mockReplay: replay };
    await cacheDraft(owner, upgraded);
    return upgraded;
  }
  if (cached) return cached;
  if (owner === 'demo') throw new Error('পরীক্ষাটি পাওয়া যায়নি।');
  const draft = asDraft(await request<Attempt>(`/attempts/${id}`));
  await cacheDraft(owner, draft);
  return draft;
}

export function pushAnswers(id: string, pending: Answers) {
  return request<Attempt>(`/attempts/${id}`, 'PATCH', pending);
}

export function refreshAttempt(id: string) {
  return request<Attempt>(`/attempts/${id}`);
}

export function sendMockAnswer(id: string, operation: AnswerOperation) {
  return request<AnswerReceipt>(`/attempts/${id}`, 'PATCH', { operation });
}

export function finishMock(id: string) {
  return request<Review>(`/attempts/${id}`, 'POST');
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
  let cached = await cachedDraft(owner, id);
  if (cached?.attempt.kind === 'mock' && !cached.mockReplay && owner !== 'demo') cached = await recoverAttempt(owner, id);
  if (cached?.review && (owner === 'demo' || cached.review.questions) && !cached.mockReplay?.operations.length) return cached.review;
  if (owner === 'demo') throw new Error('ফলাফল পাওয়া যায়নি।');
  const review = await request<Review>(`/attempts/${id}?review`).catch((error: unknown) => {
    if (cached?.review && isUnavailable(error)) return cached.review;
    throw error;
  });
  if (cached) {
    cached = { ...cached, attempt: { ...cached.attempt, completedAt: review.completedAt }, pending: {}, review };
    await cacheDraft(owner, cached);
    // A learner can open the result from Progress after another device submits.
    while (cached.mockReplay?.operations.length) {
      const operation: AnswerOperation = cached.mockReplay.operations[0];
      let receipt: AnswerReceipt;
      try {
        receipt = await sendMockAnswer(id, operation);
      } catch (failure) {
        if (isUnavailable(failure)) break;
        throw failure;
      }
      cached = { ...cached, attempt: receipt.attempt, mockReplay: acknowledgeMockChoice(cached.mockReplay, operation, receipt) };
      await cacheDraft(owner, cached);
    }
  }
  return review;
}

export async function getLocalMockReplay(owner: string, id: string) {
  return (await cachedDraft(owner, id))?.mockReplay;
}

export async function getProgress(owner: string): Promise<Result[]> {
  return owner === 'demo' ? cachedReviews(owner) : request<Result[]>('/progress');
}

export async function getExplanation(attemptId: string, questionId: string, followUp: MentorRequest) {
  const reply = await request<MentorReply>(`/attempts/${attemptId}/mentor`, 'POST', { questionId, ...followUp });
  if (reply.referenceRevisionId !== questionId) throw new Error('মেন্টরের উত্তর এই প্রশ্নের সঙ্গে মেলেনি। আবার চেষ্টা করুন।');
  return reply;
}

export function getProfile() {
  return request<{ displayName: string }>('/profile');
}

export function saveProfile(displayName: string) {
  return request<{ displayName: string }>('/profile', 'PATCH', { displayName });
}

export function deleteAccount(email: string, password: string) {
  return request<{ deleted: true }>('/account', 'DELETE', { email, password, confirm: true });
}
