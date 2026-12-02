'use server';

import { redirect } from 'next/navigation';
import { deleteLearnerAccount } from '../../lib/delete-account';
import { HttpError } from '../../lib/http';

export async function deleteAccount(form: FormData) {
  let reason = '';
  if (form.get('confirm') !== 'yes') reason = 'confirm';
  else {
    try {
      await deleteLearnerAccount(form.get('email'), form.get('password'));
    } catch (error) {
      reason = error instanceof HttpError
        ? ({ 400: 'credentials', 401: 'credentials', 403: 'staff' } as Record<number, string>)[error.status] ?? 'unavailable'
        : 'unavailable';
    }
  }
  redirect(reason ? `/delete-account?error=${reason}` : '/delete-account?deleted=1');
}
