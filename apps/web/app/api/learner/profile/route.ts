import { learnerId } from '../../../../lib/auth';
import { withActor } from '../../../../lib/db';
import { api, HttpError, requestObject } from '../../../../lib/http';

type Profile = { displayName: string };

export function GET(request: Request) {
  return api(async () => {
    const user = await learnerId(request);
    return withActor(user, async (tx) => {
      const [profile] = await tx<Profile[]>`select display_name as "displayName" from public.learner_profiles where user_id = ${user}`;
      if (!profile) throw new HttpError(404, 'Profile not found.');
      return profile;
    });
  });
}

export function PATCH(request: Request) {
  return api(async () => {
    const user = await learnerId(request);
    const body = await requestObject(request);
    if (typeof body.displayName !== 'string' || body.displayName.trim().length > 80 || Object.keys(body).length !== 1) {
      throw new HttpError(400, 'Enter a display name of at most 80 characters.');
    }
    const name = body.displayName.trim();
    return withActor(user, async (tx) => {
      const [profile] = await tx<Profile[]>`
        update public.learner_profiles set display_name = ${name}
        where user_id = ${user} returning display_name as "displayName"
      `;
      if (!profile) throw new HttpError(404, 'Profile not found.');
      return profile;
    });
  });
}
