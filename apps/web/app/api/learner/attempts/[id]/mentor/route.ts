import { learnerId } from '../../../../../../lib/auth';
import { api, HttpError, isId, requestObject } from '../../../../../../lib/http';
import { reviewAttempt } from '../../../../../../lib/learner';
import { explain } from '../../../../../../lib/mentor';

export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return api(async () => {
    const user = await learnerId(request);
    const { id } = await params;
    const { questionId, language } = await requestObject(request);
    if (!isId(id) || !isId(questionId) || (language !== 'bangla' && language !== 'banglish')) {
      throw new HttpError(400, 'Choose a reviewed question and explanation language.');
    }
    const review = await reviewAttempt(user, id);
    const question = review.mistakes.find((item) => item.id === questionId);
    if (!question) throw new HttpError(404, 'This question is unavailable for mentor review.');
    return explain(user, question, language);
  });
}
