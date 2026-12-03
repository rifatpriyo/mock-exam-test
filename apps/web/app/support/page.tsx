import Link from 'next/link';
import { authEmailFlowsEnabled } from '../../lib/auth';

export const dynamic = 'force-dynamic';

export default function Support() {
  const email = process.env.SUPPORT_EMAIL;
  return <main className="wrap login support-copy">
    <h1>সহায়তা</h1>
    <h2>মকের উত্তর পাঠানো যাচ্ছে না</h2>
    <p>পরীক্ষার সময় অ্যাপের স্টোরেজ মুছবেন না। সংযোগ ফিরলে চলমান মকে ফিরে সার্ভারের নিশ্চিতকরণ দেখুন। সময় পেরিয়ে পৌঁছানো উত্তর পর্যালোচনায় দেখা যাবে।</p>
    <h2>অ্যাকাউন্ট</h2>
    {!authEmailFlowsEnabled() && <p>এই সংস্করণে পাসওয়ার্ড পুনরুদ্ধার বন্ধ।</p>}
    <p>{authEmailFlowsEnabled() && <><Link href="/staff/recovery">পাসওয়ার্ড বদলান</Link> · </>}<Link href="/delete-account">শিক্ষার্থী অ্যাকাউন্ট মুছে ফেলুন</Link></p>
    {email && <p>সহায়তা পেতে <a href={`mailto:${email}`}>{email}</a>-এ লিখুন। অ্যাপের সংস্করণ, সমস্যার সময় ও দেখা বার্তাটি জানান। পাসওয়ার্ড বা কোড পাঠাবেন না।</p>}
    <p><Link href="/privacy">গোপনীয়তা</Link> · <Link href="/">শুরুতে ফিরুন</Link></p>
  </main>;
}
