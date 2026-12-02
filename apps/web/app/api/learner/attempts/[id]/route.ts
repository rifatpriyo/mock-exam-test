import { learnerId } from '../../../../../lib/auth';
import { api, HttpError, isId, requestObject } from '../../../../../lib/http';
import { finishAttempt, getAttempt, reviewAttempt, saveAnswers, saveMockAnswer } from '../../../../../lib/learner';

type Context = { params: Promise<{ id: string }> };

async function context(request: Request, { params }: Context) {
  const user = await learnerId(request);
  const { id } = await params;
  if (!isId(id)) throw new HttpError(404, 'Attempt not found.');
  return { user, id };
}

export function GET(request: Request, route: Context) {
  return api(async () => {
    const { user, id } = await context(request, route);
    return new URL(request.url).searchParams.has('review') ? reviewAttempt(user, id) : getAttempt(user, id);
  });
}

export function PATCH(request: Request, route: Context) {
  return api(async () => {
    const { user, id } = await context(request, route);
    const body = await requestObject(request);
    return 'operation' in body ? saveMockAnswer(user, id, body.operation) : saveAnswers(user, id, body);
  });
}

export function POST(request: Request, route: Context) {
  return api(async () => {
    const { user, id } = await context(request, route);
    return finishAttempt(user, id);
  });
}
