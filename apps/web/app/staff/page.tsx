import Link from 'next/link';
import { topics, type EditorialAction, type EditorialStatus } from '@bangla-mock-prep/domain';
import { authConfig, staffUser } from '../../lib/auth';
import { editorialContent, type StaffMock, type StaffQuestion } from '../../lib/editorial';
import { moveContentAction, saveMockAction, saveQuestionAction, signIn, signOut } from './actions';

const statusLabels: Record<EditorialStatus, string> = {
  draft: 'খসড়া', in_review: 'যাচাই চলছে', reviewed: 'যাচাই হয়েছে', published: 'প্রকাশিত',
};
const actionLabels: Record<EditorialAction, string> = {
  submit: 'যাচাইয়ে পাঠান', return: 'খসড়ায় ফেরান', approve: 'অনুমোদন করুন', publish: 'প্রকাশ করুন',
};
const actionsByStatus: Record<EditorialStatus, EditorialAction[]> = {
  draft: ['submit'], in_review: ['return', 'approve'], reviewed: ['publish'], published: [],
};
const letters = ['A', 'B', 'C', 'D'];

function QuestionForm({ item }: { item?: StaffQuestion }) {
  return (
    <form className="editor-form" action={saveQuestionAction}>
      {item && <input type="hidden" name="id" value={item.id} />}
      <label>বিষয়<select name="topic" defaultValue={item?.topic}>{topics.map((topic) => <option key={topic.id} value={topic.id}>{topic.name}</option>)}</select></label>
      <label>প্রশ্ন<textarea name="prompt" required maxLength={700} rows={2} defaultValue={item?.prompt} /></label>
      <div className="field-grid">
        {letters.map((letter, index) => (
          <label key={letter}>বিকল্প {letter}<input name={`option${index}`} maxLength={250} required defaultValue={item?.options[index]} /></label>
        ))}
      </div>
      <label>সঠিক উত্তর
        <select name="correct" required defaultValue={item?.correct ?? ''}>
          <option value="" disabled>উত্তর বেছে নিন</option>
          {letters.map((letter, index) => <option key={letter} value={index}>{letter}</option>)}
        </select>
      </label>
      <label>ব্যাখ্যা<textarea name="explanation" maxLength={1400} rows={3} required defaultValue={item?.explanation} /></label>
      <button className="button" type="submit">খসড়া সংরক্ষণ করুন</button>
    </form>
  );
}

function MockForm({ published, item }: { published: StaffQuestion[]; item?: StaffMock }) {
  if (!published.length) return <p>মক তৈরি করতে অন্তত একটি প্রশ্ন প্রকাশ করুন।</p>;
  return (
    <form className="editor-form" action={saveMockAction}>
      {item && <input type="hidden" name="id" value={item.id} />}
      <label>মকের নাম<input name="title" required maxLength={140} defaultValue={item?.title} /></label>
      <label>সময় (মিনিট)<input name="minutes" inputMode="numeric" type="number" min={1} max={180} required defaultValue={item?.minutes} /></label>
      <fieldset>
        <legend>প্রকাশিত প্রশ্ন</legend>
        {published.map((question) => (
          <label className="check-label" key={question.id}>
            <input type="checkbox" name="questions" value={question.id} defaultChecked={item?.questionIds.includes(question.id)} />
            {question.prompt}
          </label>
        ))}
      </fieldset>
      <button className="button" type="submit">খসড়া সংরক্ষণ করুন</button>
    </form>
  );
}

function Workflow({ id, status, kind }: { id: string; status: EditorialStatus; kind: 'mock' | 'question' }) {
  const available = actionsByStatus[status];
  if (!available.length) return null;
  return (
    <form className="workflow" action={moveContentAction}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="kind" value={kind} />
      {available.map((action) => (
        <button className={action === 'return' ? 'button secondary' : 'button'} key={action} name="action" value={action} type="submit">
          {actionLabels[action]}
        </button>
      ))}
    </form>
  );
}

export default async function Staff({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string }> }) {
  const [user, query] = await Promise.all([staffUser(), searchParams]);
  const configured = Boolean(authConfig());
  const dbConfigured = Boolean(process.env.DATABASE_URL);
  const content = user && dbConfigured ? await editorialContent().catch(() => null) : null;

  return (
    <>
      <header className="masthead">
        <div className="wrap masthead-inner">
          <Link href="/" className="brand"><span className="brand-mark" aria-hidden="true">ম</span> Bangla Mock Prep</Link>
          {user && <form action={signOut}><button type="submit" className="text-button">সাইন আউট</button></form>}
        </div>
      </header>
      <main className={user ? 'wrap desk' : 'wrap login'}>
        <div className="desk-heading">
          <span className="eyebrow">কনটেন্ট ডেস্ক</span>
          <h1>{user ? 'প্রশ্ন ও মক' : 'স্টাফ হিসেবে প্রবেশ করুন'}</h1>
        </div>
        {query.error && <p className="notice" role="alert">{query.error}</p>}
        {query.saved && <p className="notice" role="status">পরিবর্তন সংরক্ষিত হয়েছে।</p>}
        {!user && (configured ? (
          <form className="editor-form panel" action={signIn}>
            <label>ইমেইল<input name="email" type="email" autoComplete="username" required /></label>
            <label>পাসওয়ার্ড<input name="password" type="password" autoComplete="current-password" required /></label>
            <button className="button" type="submit">প্রবেশ করুন</button>
          </form>
        ) : <p className="notice">স্টাফ ড্যাশবোর্ড চালু করতে Supabase Auth সংযোগ দিন।</p>)}
        {user && !content && <p className="notice" role="alert">{dbConfigured ? 'ডেটাবেস থেকে তালিকা আসেনি। সংযোগ যাচাই করুন।' : 'ডেটাবেস সংযোগ সেট করুন।'}</p>}
        {content && (
          <>
            <nav className="desk-nav" aria-label="কনটেন্ট"><a href="#questions">প্রশ্ন</a><a href="#mocks">মক পরীক্ষা</a></nav>
            <section id="questions" aria-labelledby="questions-heading">
              <h2 id="questions-heading">প্রশ্ন</h2>
              <details className="panel"><summary>নতুন প্রশ্ন</summary><QuestionForm /></details>
              {!content.questions.length && <p className="empty">প্রথম প্রশ্নের খসড়া তৈরি করুন।</p>}
              {content.questions.map((question) => (
                <details key={question.id} className="panel content-item">
                  <summary><span>{question.prompt}</span><span className="pill">{statusLabels[question.status]}</span></summary>
                  <p>{topics.find((topic) => topic.id === question.topic)?.name}</p>
                  <ol type="A" className="review-options">{question.options.map((option, index) => <li key={option}>{option} {index === question.correct && <strong> · সঠিক</strong>}</li>)}</ol>
                  <p>{question.explanation}</p>
                  {question.status === 'draft' && <details className="nested"><summary>খসড়া সম্পাদনা করুন</summary><QuestionForm item={question} /></details>}
                  <Workflow id={question.id} status={question.status} kind="question" />
                </details>
              ))}
            </section>
            <section id="mocks" aria-labelledby="mocks-heading">
              <h2 id="mocks-heading">মক পরীক্ষা</h2>
              <details className="panel"><summary>নতুন মক</summary><MockForm published={content.questions.filter(({ status }) => status === 'published')} /></details>
              {!content.mocks.length && <p className="empty">প্রকাশিত প্রশ্ন থেকে প্রথম মক তৈরি করুন।</p>}
              {content.mocks.map((mock) => (
                <details key={mock.id} className="panel content-item">
                  <summary><span>{mock.title}</span><span className="pill">{statusLabels[mock.status]}</span></summary>
                  <p>{mock.minutes.toLocaleString('bn-BD')} মিনিট · {mock.questionIds.length.toLocaleString('bn-BD')} প্রশ্ন</p>
                  <ol>{mock.questionIds.map((id) => <li key={id}>{content.questions.find((question) => question.id === id)?.prompt ?? 'প্রশ্ন পাওয়া যায়নি'}</li>)}</ol>
                  {mock.status === 'draft' && <details className="nested"><summary>খসড়া সম্পাদনা করুন</summary><MockForm item={mock} published={content.questions.filter(({ status }) => status === 'published')} /></details>}
                  <Workflow id={mock.id} status={mock.status} kind="mock" />
                </details>
              ))}
            </section>
          </>
        )}
      </main>
    </>
  );
}
