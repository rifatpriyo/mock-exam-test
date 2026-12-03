import Link from 'next/link';
import { redirect } from 'next/navigation';
import { authConfig, authEmailFlowsEnabled } from '../../../lib/auth';
import { requestCode, resetPassword } from './actions';

export default async function Recovery({ searchParams }: { searchParams: Promise<{ requested?: string; error?: string }> }) {
  if (!authEmailFlowsEnabled()) redirect('/staff');
  const query = await searchParams;
  return (
    <main className="wrap login">
      <div className="desk-heading">
        <h1>পাসওয়ার্ড বদলান</h1>
        <Link href="/staff">স্টাফ প্রবেশে ফিরুন</Link>
      </div>
      {query.requested && <p className="notice" role="status">এই ইমেইলে অ্যাকাউন্ট থাকলে একবার ব্যবহারের কোড পাঠানো হয়েছে।</p>}
      {query.error && <p className="notice" role="alert">ইমেইল, কোড ও পাসওয়ার্ড যাচাই করুন। কোডের মেয়াদ শেষ হলে নতুন কোড নিন।</p>}
      {authConfig() ? (
        <>
          <form className="editor-form panel" action={requestCode}>
            <label>ইমেইল<input name="email" type="email" autoComplete="username" required maxLength={254} /></label>
            <button type="submit" className="button secondary">কোড পাঠান</button>
          </form>
          <form className="editor-form panel content-item" action={resetPassword}>
            <label>ইমেইল<input name="email" type="email" autoComplete="username" required maxLength={254} /></label>
            <label>ইমেইলের কোড<input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6,10}" maxLength={10} required /></label>
            <label>নতুন পাসওয়ার্ড<input type="password" name="password" autoComplete="new-password" minLength={8} maxLength={72} required /></label>
            <button type="submit" className="button">পাসওয়ার্ড সংরক্ষণ করুন</button>
          </form>
        </>
      ) : <p className="notice">পাসওয়ার্ড বদলাতে Supabase Auth সংযোগ দিন।</p>}
    </main>
  );
}
