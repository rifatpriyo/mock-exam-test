import { learnerId } from '../../../../lib/auth';
import { api, requestObject } from '../../../../lib/http';
import { parseSource, startAttempt } from '../../../../lib/learner';

export function POST(request: Request) {
  return api(async () => startAttempt(await learnerId(request), parseSource(await requestObject(request))));
}
