'use server';

import { redirect } from 'next/navigation';
import { staffClient, staffUser } from '../../lib/auth';
import { currentStaffRole, importQuestions, moveContent, reviseContent, saveMock, saveQuestion } from '../../lib/editorial';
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
  const role = data.user && await currentStaffRole(data.user.id).catch(() => null);
  if (!role) {
    await client.auth.signOut({ scope: 'local' });
    message('এই অ্যাকাউন্টে স্টাফ অ্যাক্সেস নেই।');
  }
  redirect('/staff');
}

export async function signOut() {
  const { error } = await (await staffClient(true)).auth.signOut({ scope: 'local' });
  if (error) message('সাইন আউট করা যায়নি। আবার চেষ্টা করুন।');
  redirect('/staff');
}

async function mutate(operation: (userId: string, form: FormData) => Promise<void>, form: FormData, section: string) {
  const user = await staffUser();
  if (!user) message('স্টাফ হিসেবে আবার প্রবেশ করুন।');

  try {
    await operation(user.id, form);
  } catch (error) {
    if (error instanceof HttpError) message(error.message);
    const code = error instanceof Error && 'code' in error ? error.code : null;
    if (code === '42501') message('এই কাজটির জন্য আপনার অনুমতি নেই।');
    if (code === 'P0003') message('এই সংস্করণটি অন্য একটি ট্যাবে বা অ্যাকাউন্টে বদলেছে। তালিকা থেকে নতুন সংস্করণ খুলুন।');
    if (code === 'P0004') message('মকের প্রশ্নগুলোর অবস্থা যাচাই করুন। মক অনুমোদন বা প্রকাশের আগে সব প্রশ্ন প্রকাশ করতে হবে।');
    if (code === 'P0002' || code === '23505') message('সংস্করণটির অবস্থা বদলেছে। তালিকা থেকে আবার চেষ্টা করুন।');
    if (code === '23514') message('খসড়ার তথ্য যাচাই করে আবার চেষ্টা করুন।');
    console.error('Staff content change failed', error instanceof Error ? error.name : 'UnknownError');
    message('পরিবর্তনটি সংরক্ষণ করা যায়নি। আবার চেষ্টা করুন।');
  }
  redirect(`/staff?saved=1${form.get('action') === 'publish' ? '&published=1' : ''}#${section}`);
}

export async function importQuestionsAction(_previous: { message: string }, form: FormData) {
  const user = await staffUser().catch(() => null);
  if (user?.role !== 'editor') return { message: 'CSV আমদানির জন্য সম্পাদক হিসেবে প্রবেশ করুন।' };
  const csv = form.get('csv');
  if (typeof csv !== 'string') return { message: 'একটি CSV ফাইল বেছে নিন।' };
  try {
    const { issues } = await importQuestions(user.id, csv);
    if (issues.length) return { message: issues.map(({ line, message }) => `লাইন ${line} · ${message}`).join('\n') };
  } catch {
    return { message: 'ব্যাচটি সংরক্ষণ করা যায়নি। কোনো প্রশ্ন যোগ হয়নি। আবার চেষ্টা করুন।' };
  }
  redirect('/staff?saved=1#questions');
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

export async function reviseContentAction(form: FormData) {
  return mutate(reviseContent, form, form.get('kind') === 'mock' ? 'mocks' : 'questions');
}
