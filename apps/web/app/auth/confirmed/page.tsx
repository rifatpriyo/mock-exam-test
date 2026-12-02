import Link from 'next/link';
import { ConfirmationMessage } from './clear-fragment';

export default function Confirmed() {
  return <main className="wrap login support-copy">
    <h1>ইমেইল নিশ্চিতকরণ</h1>
    <ConfirmationMessage />
    <Link href="/support">সহায়তা</Link>
  </main>;
}
