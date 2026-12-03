import Link from 'next/link';
import { authEmailFlowsEnabled } from '../../lib/auth';
import { deleteAccount } from './actions';

const errors: Record<string, string> = {
  confirm: 'অ্যাকাউন্ট মুছে ফেলার সম্মতি দিন।',
  credentials: 'ইমেইল ও পাসওয়ার্ড যাচাই করুন।',
  staff: 'স্টাফ অ্যাকাউন্টের জন্য সহায়তায় যোগাযোগ করুন।',
  unavailable: 'এখন অ্যাকাউন্ট মুছে ফেলা যাচ্ছে না। আবার চেষ্টা করুন বা সহায়তায় যোগাযোগ করুন।',
};

export default async function DeleteAccount({ searchParams }: { searchParams: Promise<{ deleted?: string; error?: string }> }) {
  const query = await searchParams;
  return <main className="wrap login">
    <h1>শিক্ষার্থী অ্যাকাউন্ট মুছে ফেলুন</h1>
    <p>অ্যাকাউন্ট, প্রোফাইল, পরীক্ষার উত্তর ও অগ্রগতি স্থায়ীভাবে মুছে যাবে।</p>
    {query.deleted === '1' ? <p className="notice notice-success" role="status">অ্যাকাউন্ট মুছে ফেলা হয়েছে।</p> :
      <form action={deleteAccount} className="editor-form panel">
        {query.error && Object.hasOwn(errors, query.error) && <p className="notice notice-error" role="alert">{errors[query.error]}</p>}
        <label>ইমেইল<input name="email" type="email" autoComplete="username" required maxLength={320} /></label>
        <label>পাসওয়ার্ড<input name="password" type="password" autoComplete="current-password" required maxLength={256} /></label>
        <label className="check-label"><input name="confirm" type="checkbox" value="yes" required />আমি বুঝেছি এই কাজ ফেরানো যাবে না।</label>
        <button type="submit" className="button">স্থায়ীভাবে মুছে ফেলুন</button>
      </form>}
    <p>{authEmailFlowsEnabled() && <><Link href="/staff/recovery">পাসওয়ার্ড ভুলে গেছেন?</Link> · </>}<Link href="/privacy">গোপনীয়তা</Link> · <Link href="/support">সহায়তা</Link></p>
  </main>;
}
