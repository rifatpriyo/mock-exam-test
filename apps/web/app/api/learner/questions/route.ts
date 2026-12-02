import { isTopic } from '@bangla-mock-prep/domain';
import { learnerId } from '../../../../lib/auth';
import { api, HttpError } from '../../../../lib/http';
import { publishedQuestions } from '../../../../lib/learner';

export function GET(request: Request) {
  return api(async () => {
    await learnerId(request);
    const topic = new URL(request.url).searchParams.get('topic');
    if (!isTopic(topic)) throw new HttpError(400, 'Choose a valid topic.');
    return publishedQuestions(topic);
  });
}
