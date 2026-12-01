'use server';

import { redirect } from 'next/navigation';
import { staffClient, staffUser } from '../../lib/auth';
import { moveContent, saveMock, saveQuestion } from '../../lib/editorial';
import { HttpError } from '../../lib/http';

function message(error: string): never {
  redirect(`/staff?error=${encodeURIComponent(error)}`);
}

export async function signIn(form: FormData) {
  const email = form.get('email');
  const password = form.get('password');
  if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
    message('ইমেইল ও পাসওয়ার্ড লিখুন।');
  }
  const client = await staffClient(true);
  const { data, error } = await client.auth.signInWithPassword({ email: email.trim(), password });
  if (error) message('ইমেইল বা পাসওয়ার্ড যাচাই করে আবার চেষ্টা করুন।');
  if (data.user?.app_metadata.role !== 'staff') {
    await client.auth.signOut();
    message('এই অ্যাকাউন্টে স্টাফ অ্যাক্সেস নেই।');
  }
  redirect('/staff');
}

export async function signOut() {
  await (await staffClient(true)).auth.signOut();
  redirect('/staff');
}

async function mutate(operation: (userId: string, form: FormData) => Promise<void>, form: FormData, section: string) {
  const user = await staffUser();
  if (!user) message('স্টাফ হিসেবে আবার প্রবেশ করুন।');

  try {
    await operation(user.id, form);
  } catch (error) {
    if (error instanceof HttpError) message(error.message);
    console.error('Staff content change failed', error instanceof Error ? error.name : 'UnknownError');
    message('পরিবর্তনটি সংরক্ষণ করা যায়নি। আবার চেষ্টা করুন।');
  }
  redirect(`/staff?saved=1#${section}`);
}

export async function saveQuestionAction(form: FormData) {
  return mutate(saveQuestion, form, 'questions');
}

export async function saveMockAction(form: FormData) {
  return mutate(saveMock, form, 'mocks');
}

export async function moveContentAction(form: FormData) {
  return mutate(moveContent, form, form.get('kind') === 'mock' ? 'mocks' : 'questions');
}
