import { learnerId } from '../../../lib/auth';
import { api } from '../../../lib/http';
import { catalog } from '../../../lib/learner';

export function GET(request: Request) {
  return api(async () => catalog(await learnerId(request)));
}
