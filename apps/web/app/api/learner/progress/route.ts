import { learnerId } from '../../../../lib/auth';
import { api } from '../../../../lib/http';
import { progress } from '../../../../lib/learner';

export function GET(request: Request) {
  return api(async () => progress(await learnerId(request)));
}
