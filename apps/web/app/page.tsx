import Link from 'next/link';
import { sampleQuestions, topics } from '@bangla-mock-prep/domain';

export default function Home() {
  const example = sampleQuestions.find(({ topic }) => topic === 'math')!;
  return (
    <>
      <header className="masthead">
        <div className="wrap masthead-inner">
          <Link href="/" className="brand"><span className="brand-mark" aria-hidden="true">ম</span> Bangla Mock Prep</Link>
          <Link href="/staff" className="masthead-link">স্টাফ ড্যাশবোর্ড</Link>
        </div>
      </header>
      <main className="wrap welcome">
        <section className="welcome-copy">
          <span className="eyebrow">কনটেন্ট ডেস্ক</span>
          <h1>চাকরির প্রস্তুতির<br className="wide-break" /> প্রশ্ন তৈরি করুন</h1>
          <p>বিষয়ভিত্তিক অনুশীলন ও সময় বেঁধে দেওয়া মকের জন্য প্রশ্ন লিখুন, যাচাই করুন ও প্রকাশ করুন।</p>
          <Link href="/staff" className="button">স্টাফ হিসেবে প্রবেশ করুন</Link>
        </section>
        <section className="example-panel" aria-labelledby="example">
          <div className="example-heading">
            <span id="example" className="eyebrow">নমুনা প্রশ্ন</span>
            <span className="pill">{topics.find(({ id }) => id === example.topic)?.name}</span>
          </div>
          <h2>{example.prompt}</h2>
          <ol className="sample-options" type="A">
            {example.options.map((option, index) => (
              <li key={option} className={index === example.correct ? 'correct' : undefined}>
                <span>{option}</span>{index === example.correct && <span className="answer-mark">সঠিক উত্তর</span>}
              </li>
            ))}
          </ol>
          <p className="sample-explanation">{example.explanation}</p>
        </section>
      </main>
      <footer className="wrap public-footer"><Link href="/support">সহায়তা</Link><Link href="/privacy">গোপনীয়তা</Link>
        <Link href="/delete-account">শিক্ষার্থী অ্যাকাউন্ট মুছে ফেলুন</Link></footer>
    </>
  );
}
