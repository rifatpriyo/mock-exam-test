import Link from 'next/link';
import { isTopic, topics, type EditorialAction, type EditorialStatus } from '@bangla-mock-prep/domain';
import { authConfig, authEmailFlowsEnabled, staffUser } from '../../lib/auth';
import { editorialContent, questionPageSize, type StaffMock, type StaffQuestion, type StaffRole } from '../../lib/editorial';
import { moveContentAction, reviseContentAction, saveMockAction, saveQuestionAction, signIn, signOut } from './actions';
import { CsvImport, MockForm, PublicationForm, QuestionEditor, StaffNavigation } from './editor-tools';
import { Badge } from '../../components/ui/badge';
import { Breadcrumb, BreadcrumbItem, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from '../../components/ui/breadcrumb';

const statusLabels: Record<EditorialStatus, string> = {
  draft: 'খসড়া', in_review: 'যাচাই চলছে', reviewed: 'যাচাই হয়েছে', published: 'প্রকাশিত',
};
const actionLabels: Record<EditorialAction, string> = {
  submit: 'যাচাইয়ে পাঠান', return: 'খসড়ায় ফেরান', approve: 'অনুমোদন করুন', publish: 'প্রকাশ করুন',
};
const actionsByStatus: Record<EditorialStatus, EditorialAction[]> = {
  draft: ['submit'], in_review: ['return', 'approve'], reviewed: ['publish'], published: [],
};
const difficultyLabels = { easy: 'সহজ', medium: 'মাঝারি', hard: 'কঠিন' };

function RevisionAudit({ item }: { item: StaffQuestion | StaffMock }) {
  return (
    <>
      <a className="skip-link" href="#staff-main">মূল অংশে যান</a>
      {item.reviewNote && <p className="notice"><strong>পর্যালোচকের নোট</strong> · {item.reviewNote}</p>}
      {item.publishedAt && <p className="desk-meta">
        প্রকাশ করেছেন {item.publisher ?? 'রেকর্ডে নেই'} · <time dateTime={new Date(item.publishedAt).toISOString()}>
          {new Date(item.publishedAt).toLocaleString('bn-BD', { timeZone: 'Asia/Dhaka' })}
        </time>
      </p>}
    </>
  );
}

function Workflow({ item, kind, role }: {
  item: StaffQuestion | StaffMock; kind: 'mock' | 'question'; role: StaffRole;
}) {
  if (item.revisable) return (
    <form className="workflow" action={reviseContentAction}>
      <input type="hidden" name="id" value={item.id} />
      <input type="hidden" name="kind" value={kind} />
      <button type="submit" className="button secondary">সংশোধনের খসড়া তৈরি করুন</button>
    </form>
  );
  const available = actionsByStatus[item.status].filter((action) => action === 'submit' ? item.editable : role === 'reviewer');
  if (!available.length) return null;
  return (
    <div className="workflow">
      {available.map((action) => (
        action === 'publish' ? <PublicationForm key={action} action={moveContentAction} item={item} kind={kind} /> :
          <form key={action} className={action === 'return' ? 'return-note' : undefined} action={moveContentAction}>
          <input type="hidden" name="id" value={item.id} />
          <input type="hidden" name="kind" value={kind} />
          <input type="hidden" name="editToken" value={item.editToken} />
          <input type="hidden" name="action" value={action} />
          {action === 'return' && <label className="return-note">ফেরানোর কারণ
            <textarea name="note" rows={2} maxLength={1000} required />
          </label>}
          <button className={action === 'return' ? 'button secondary' : 'button'} type="submit">{actionLabels[action]}</button>
        </form>
      ))}
    </div>
  );
}

export default async function Staff({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string; published?: string; recovered?: string; q?: string; topic?: string; status?: string; page?: string }> }) {
  const [user, query] = await Promise.all([staffUser().catch(() => null), searchParams]);
  const configured = Boolean(authConfig());
  const dbConfigured = Boolean(process.env.DATABASE_URL);
  const search = typeof query.q === 'string' ? query.q.trim().slice(0, 120) : '';
  const topic = isTopic(query.topic) ? query.topic : '';
  const status = typeof query.status === 'string' && Object.hasOwn(statusLabels, query.status) ? query.status : '';
  const requestedPage = typeof query.page === 'string' && /^\d{1,9}$/.test(query.page) ? Math.max(1, Number(query.page)) : 1;
  const content = user ? await editorialContent(user.id, { search, topic, status, page: requestedPage }).catch(() => null) : null;
  const matches = (...values: string[]) => values.join(' ').toLocaleLowerCase().includes(search.toLocaleLowerCase());
  const selectable = content?.selectable ?? [];
  const questions = content?.questions ?? [];
  const mocks = content?.mocks.filter((item) => matches(item.title, statusLabels[item.status])) ?? [];
  const topicRows = content?.topics.filter((item) => matches(item.name, item.id)) ?? [];
  const page = content?.page ?? 1;
  const total = content?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / questionPageSize));
  const bn = (value: number) => value.toLocaleString('bn-BD');
  const bankLink = (target: number) => {
    const params = new URLSearchParams();
    if (search) params.set('q', search);
    if (topic) params.set('topic', topic);
    if (status) params.set('status', status);
    if (target > 1) params.set('page', String(target));
    return `/staff${params.size ? `?${params}` : ''}#questions`;
  };

  return (
    <>
      <header className="masthead">
        <div className="wrap masthead-inner">
          <Link href="/" className="brand"><span className="brand-mark" aria-hidden="true">ম</span> Bangla Mock Prep</Link>
          {user && <div className="masthead-tools"><StaffNavigation mobile /><form action={signOut}><button type="submit" className="text-button">সাইন আউট</button></form></div>}
        </div>
      </header>
      <div className={user ? 'wrap staff-shell' : undefined}>
      {user && <aside className="staff-sidebar"><StaffNavigation /></aside>}
      <main id="staff-main" tabIndex={-1} className={user ? 'desk' : 'wrap login'}>
        {user && <Breadcrumb aria-label="বর্তমান অবস্থান"><BreadcrumbList>
          <BreadcrumbItem>কনটেন্ট ডেস্ক</BreadcrumbItem><BreadcrumbSeparator />
          <BreadcrumbItem><BreadcrumbPage>প্রশ্ন ও মক</BreadcrumbPage></BreadcrumbItem>
        </BreadcrumbList></Breadcrumb>}
        <div className="desk-heading">
          <span className="eyebrow">{!user ? 'কনটেন্ট ডেস্ক' : user.role === 'editor' ? 'সম্পাদক' : 'পর্যালোচক'}</span>
          <h1>{user ? 'প্রশ্ন ও মক' : 'স্টাফ হিসেবে প্রবেশ করুন'}</h1>
        </div>
        {query.error && <p className="notice notice-error" role="alert">{query.error}</p>}
        {query.saved && <p className="notice notice-success" role="status">{query.published === '1' ? 'সংস্করণটি প্রকাশিত হয়েছে।' : 'পরিবর্তন সংরক্ষিত হয়েছে।'}</p>}
        {query.recovered && <p className="notice" role="status">পাসওয়ার্ড বদলেছে। নতুন পাসওয়ার্ড দিয়ে প্রবেশ করুন।</p>}
        {!user && (configured && dbConfigured ? (
          <form className="editor-form panel" action={signIn}>
            <label>ইমেইল<input name="email" type="email" autoComplete="username" required /></label>
            <label>পাসওয়ার্ড<input name="password" type="password" autoComplete="current-password" required /></label>
            <button className="button" type="submit">প্রবেশ করুন</button>
            {authEmailFlowsEnabled() && <Link href="/staff/recovery">পাসওয়ার্ড ভুলে গেছেন?</Link>}
          </form>
        ) : <p className="notice">স্টাফ ড্যাশবোর্ড চালু করতে Auth এবং ডেটাবেস সংযোগ দিন।</p>)}
        {user && !content && <div className="notice notice-error">
          <p role="alert">ডেটাবেস থেকে তালিকা আসেনি।</p>
          <Link href={bankLink(requestedPage)}>আবার চেষ্টা করুন</Link>
        </div>}
        {user && content && (
          <>
            <form className="desk-search panel" action="/staff">
              <label>বিষয়, প্রশ্ন বা মক খুঁজুন<input name="q" type="search" defaultValue={search} maxLength={120} /></label>
              <label>প্রশ্নের বিষয়<select name="topic" defaultValue={topic}><option value="">সব বিষয়</option>
                {topics.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</select></label>
              <label>প্রশ্নের অবস্থা<select name="status" defaultValue={status}><option value="">সব অবস্থা</option>
                {Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
              <button className="button" type="submit">খুঁজুন</button>
              {(search || topic || status) && <Link className="button secondary" href="/staff">খোঁজ মুছুন</Link>}
            </form>
            <section id="topics" aria-labelledby="topics-heading">
              <h2 id="topics-heading">বিষয়</h2>
              {topicRows.length ? <ul className="topic-list">{topicRows.map(({ id, name }) => <li key={id}><Link href={`/staff?topic=${encodeURIComponent(id)}#questions`}>{name}</Link></li>)}</ul>
                : <p>মিল পাওয়া যায়নি।</p>}
            </section>
            <section id="questions" aria-labelledby="questions-heading">
              <div className="section-heading"><h2 id="questions-heading">প্রশ্ন</h2><p>{bn(total)}টি সংস্করণ</p></div>
              {user.role === 'editor' && <>
                <details className="panel"><summary>নতুন প্রশ্ন</summary><QuestionEditor action={saveQuestionAction} /></details>
                <details className="panel content-item"><summary>CSV আমদানি</summary><CsvImport /></details>
              </>}
              {!questions.length && <p className="panel empty">{search || topic || status ? 'মিল পাওয়া যায়নি।' : 'তালিকায় কোনো প্রশ্ন নেই।'}</p>}
              {questions.map((question) => (
                <details key={question.id} className="panel content-item">
                  <summary><span>{question.prompt}</span><Badge className="revision-badge" data-status={question.status}>{statusLabels[question.status]} · সংস্করণ {bn(question.revision)}</Badge></summary>
                  <p>{topics.find((topic) => topic.id === question.topic)?.name} · {difficultyLabels[question.difficulty]}</p>
                  <ol type="A" className="review-options">{question.options.map((option, index) => <li key={index}>{option} {index === question.correct && <strong> · সঠিক</strong>}</li>)}</ol>
                  <p>{question.explanation}</p>
                  <RevisionAudit item={question} />
                  {question.editable && <details className="nested"><summary>খসড়া সম্পাদনা করুন</summary><QuestionEditor key={question.editToken} action={saveQuestionAction} item={question} /></details>}
                  <Workflow item={question} kind="question" role={user.role} />
                </details>
              ))}
              {pages > 1 && <nav aria-label="প্রশ্নের পৃষ্ঠা" className="pagination">
                {page > 1 && <Link className="button secondary" href={bankLink(page - 1)}>আগের পৃষ্ঠা</Link>}
                <span aria-current="page">পৃষ্ঠা {bn(page)} / {bn(pages)}</span>
                {page < pages && <Link className="button secondary" href={bankLink(page + 1)}>পরের পৃষ্ঠা</Link>}
              </nav>}
            </section>
            <section id="mocks" aria-labelledby="mocks-heading">
              <h2 id="mocks-heading">মক পরীক্ষা</h2>
              {user.role === 'editor' && <details className="panel"><summary>নতুন মক</summary><MockForm action={saveMockAction} questions={selectable} /></details>}
              {!mocks.length && <p className="empty">{search ? 'মিল পাওয়া যায়নি।' : 'তালিকায় কোনো মক নেই।'}</p>}
              {mocks.map((mock) => (
                <details key={mock.id} className="panel content-item">
                  <summary><span>{mock.title}</span><Badge className="revision-badge" data-status={mock.status}>{statusLabels[mock.status]} · সংস্করণ {bn(mock.revision)}</Badge></summary>
                  <p>{mock.minutes.toLocaleString('bn-BD')} মিনিট · {mock.questionIds.length.toLocaleString('bn-BD')} প্রশ্ন</p>
                  <RevisionAudit item={mock} />
                  <details className="nested"><summary>শিক্ষার্থী যা দেখবেন</summary>
                    <ol>{mock.questionIds.map((id) => {
                      const question = selectable.find((entry) => entry.id === id);
                      return <li key={id}>{question?.prompt ?? 'প্রশ্নটি এখন যাচাইয়ের বাইরে আছে।'}{question &&
                        <ol type="A">{question.options.map((option, index) => <li key={index}>{option}</li>)}</ol>}</li>;
                    })}</ol>
                  </details>
                  {mock.editable && <details className="nested"><summary>খসড়া সম্পাদনা করুন</summary>
                    <MockForm action={saveMockAction} item={mock} questions={selectable} />
                  </details>}
                  <Workflow item={mock} kind="mock" role={user.role} />
                </details>
              ))}
            </section>
          </>
        )}
      </main>
      </div>
    </>
  );
}
