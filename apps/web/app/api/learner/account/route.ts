import { learnerId } from '../../../../lib/auth';
import { deleteLearnerAccount } from '../../../../lib/delete-account';
import { api, HttpError, requestObject } from '../../../../lib/http';

export function DELETE(request: Request) {
  return api(async () => {
    const userId = await learnerId(request);
    const body = await requestObject(request);
    if (body.confirm !== true) throw new HttpError(400, 'Confirm account deletion.');
    return deleteLearnerAccount(body.email, body.password, userId);
  });
}
