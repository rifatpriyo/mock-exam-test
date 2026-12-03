import Link from 'next/link';
import { authEmailFlowsEnabled } from '../../../lib/auth';
import { ConfirmationMessage } from './clear-fragment';

export const dynamic = 'force-dynamic';

export default function Confirmed() {
  return <main className="wrap login support-copy">
    <h1>ইমেইল নিশ্চিতকরণ</h1>
    <ConfirmationMessage emailFlowsEnabled={authEmailFlowsEnabled()} />
    <Link href="/support">সহায়তা</Link>
  </main>;
}
