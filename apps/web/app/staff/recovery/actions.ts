'use server';

import { isNewPassword, isRecoveryCode } from '@bangla-mock-prep/domain';
import { redirect } from 'next/navigation';
import { authConfig, authEmailFlowsEnabled, transientAuthClient } from '../../../lib/auth';

function retry(): never {
  redirect('/staff/recovery?error=1');
}

export async function requestCode(form: FormData) {
  if (!authEmailFlowsEnabled()) redirect('/staff');
  const email = form.get('email');
  if (!authConfig() || typeof email !== 'string' || !email.trim() || email.length > 254) retry();
  await transientAuthClient().auth.resetPasswordForEmail(email.trim());
  redirect('/staff/recovery?requested=1');
}

export async function resetPassword(form: FormData) {
  if (!authEmailFlowsEnabled()) redirect('/staff');
  const email = form.get('email');
  const token = form.get('code');
  const password = form.get('password');
  if (!authConfig() || typeof email !== 'string' || !email.trim() || email.length > 254
    || typeof token !== 'string' || !isRecoveryCode(token.trim())
    || typeof password !== 'string' || !isNewPassword(password)) retry();
  const client = transientAuthClient();
  const verified = await client.auth.verifyOtp({ email: email.trim(), token: token.trim(), type: 'recovery' });
  if (verified.error || !verified.data.session) retry();
  const { error } = await client.auth.updateUser({ password });
  await client.auth.signOut({ scope: error ? 'local' : 'global' });
  if (error) retry();
  redirect('/staff?recovered=1');
}
