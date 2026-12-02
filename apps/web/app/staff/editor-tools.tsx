'use client';

import { useActionState, useId, useRef, useState, type FormEvent } from 'react';
import { useFormStatus } from 'react-dom';
import { BookOpen, ClipboardList, Layers3, Menu } from 'lucide-react';
import { topics, type EditorialStatus, type Question } from '@bangla-mock-prep/domain';
import { csvHeader, maxCsvBytes, previewQuestions } from '../../lib/question-csv';
import type { StaffMock, StaffQuestion } from '../../lib/editorial';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Textarea } from '../../components/ui/textarea';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogTitle, DialogTrigger } from '../../components/ui/dialog';
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from '../../components/ui/sheet';
import { importQuestionsAction } from './actions';

type SelectableQuestion = Question & { revision: number; status: EditorialStatus };
const workflowLabels = { draft: 'খসড়া', in_review: 'যাচাই চলছে', reviewed: 'যাচাই হয়েছে', published: 'প্রকাশিত' };
const difficultyLabels = { easy: 'সহজ', medium: 'মাঝারি', hard: 'কঠিন' };
const letters = ['A', 'B', 'C', 'D'];
const destinations = [
  { href: '#topics', label: 'বিষয়', Icon: Layers3 },
  { href: '#questions', label: 'প্রশ্ন', Icon: BookOpen },
  { href: '#mocks', label: 'মক পরীক্ষা', Icon: ClipboardList },
] as const;

export function StaffNavigation({ mobile = false }: { mobile?: boolean }) {
  const links = <nav className="sidebar-links" aria-label="কনটেন্ট">
    {destinations.map(({ href, label, Icon }) => {
      const link = <a key={href} href={href}><Icon size={18} aria-hidden />{label}</a>;
      return mobile ? <SheetClose asChild key={href}>{link}</SheetClose> : link;
    })}
  </nav>;
  if (!mobile) return links;
  return <div className="staff-mobile-nav"><Sheet>
    <SheetTrigger asChild><Button type="button" variant="outline" className="button secondary"><Menu aria-hidden />মেনু</Button></SheetTrigger>
    <SheetContent side="left" className="staff-sheet" showCloseButton={false}>
      <SheetTitle>কনটেন্ট ডেস্ক</SheetTitle>
      <SheetDescription>কোন তালিকায় যেতে চান?</SheetDescription>
      {links}
      <SheetClose asChild><Button type="button" variant="outline" className="button secondary">মেনু বন্ধ করুন</Button></SheetClose>
    </SheetContent>
  </Sheet></div>;
}

export function PublicationForm({ action, item, kind }: {
  action: (data: FormData) => Promise<void>; item: StaffQuestion | StaffMock; kind: 'question' | 'mock';
}) {
  const id = useId();
  const title = 'title' in item ? item.title : item.prompt;
  return <Dialog>
    <form id={id} action={action}>
      <input type="hidden" name="id" value={item.id} />
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="editToken" value={item.editToken} />
      <input type="hidden" name="action" value="publish" />
      <DialogTrigger asChild><Button type="button" className="button">প্রকাশ করুন</Button></DialogTrigger>
    </form>
    <DialogContent className="publish-dialog" showCloseButton={false}>
      <DialogTitle>সংস্করণ {item.revision.toLocaleString('bn-BD')} প্রকাশ করবেন?</DialogTitle>
      <DialogDescription>প্রকাশের পর শিক্ষার্থীরা এই সংস্করণ দেখতে পাবেন। চলমান পরীক্ষায় আগের প্রশ্ন ও নম্বরের নিয়ম বহাল থাকবে।</DialogDescription>
      <p className="publication-item">{title}</p>
      <DialogFooter className="publication-actions">
        <DialogClose asChild><Button type="button" variant="outline" className="button secondary">ফিরে যান</Button></DialogClose>
        <Button type="submit" form={id} className="button">প্রকাশ নিশ্চিত করুন</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}

function DraftSave() {
  const { pending } = useFormStatus();
  return <Button className="button" type="submit" disabled={pending}>{pending ? 'সংরক্ষণ চলছে…' : 'খসড়া সংরক্ষণ করুন'}</Button>;
}

export function QuestionEditor({ action, item }: {
  action: (data: FormData) => Promise<void>; item?: StaffQuestion;
}) {
  const id = useId();
  const [prompt, setPrompt] = useState(item?.prompt ?? '');
  const [options, setOptions] = useState<string[]>(item?.options ?? ['', '', '', '']);
  const [errors, setErrors] = useState<Record<string, string>>({});

  function validate(event: FormEvent<HTMLFormElement>) {
    const form = event.currentTarget;
    const values = new FormData(form);
    const issues: Record<string, string> = {};
    for (const [name, problem] of [['prompt', 'প্রশ্ন লিখুন।'], ['explanation', 'সমাধানের ব্যাখ্যা লিখুন।'], ['correct', 'সঠিক উত্তর বেছে নিন।']]) {
      if (!String(values.get(name) ?? '').trim()) issues[name] = problem;
    }
    const seen = new Set<string>();
    letters.forEach((_, index) => {
      const name = `option${index}`;
      const value = String(values.get(name) ?? '').trim();
      if (!value) issues[name] = 'এই বিকল্পটি লিখুন।';
      else if (seen.has(value)) issues[name] = 'বিকল্পটি আগে দেওয়া হয়েছে। ভিন্ন উত্তর লিখুন।';
      seen.add(value);
    });
    setErrors(issues);
    const invalid = Object.keys(issues)[0];
    if (invalid) {
      event.preventDefault();
      (form.elements.namedItem(invalid) as HTMLElement | null)?.focus();
    }
  }

  function field(name: string) {
    return { name, id: `${id}-${name}`, 'aria-invalid': Boolean(errors[name]), 'aria-describedby': errors[name] ? `${id}-${name}-error` : undefined };
  }
  function feedback(name: string) {
    return errors[name] && <p className="field-error" role="alert" id={`${id}-${name}-error`}>{errors[name]}</p>;
  }
  const preview = <>
    <p className="preview-prompt">{prompt.trim() || 'প্রশ্ন লিখলে এখানে দেখা যাবে।'}</p>
    <ol className="sample-options">{options.map((option, index) => <li key={index}>{option.trim() || 'বিকল্প লিখুন'}</li>)}</ol>
  </>;

  return <div className="question-editor">
    <form className="editor-form" action={action} onSubmit={validate} noValidate>
      {item && <><input type="hidden" name="id" value={item.id} /><input type="hidden" name="editToken" value={item.editToken} /></>}
      <div className="field-grid">
        <div className="editor-field"><Label htmlFor={`${id}-topic`}>বিষয়</Label>
          <select id={`${id}-topic`} name="topic" defaultValue={item?.topic}>{topics.map((topic) => <option key={topic.id} value={topic.id}>{topic.name}</option>)}</select>
        </div>
        <div className="editor-field"><Label htmlFor={`${id}-difficulty`}>কঠিনতা</Label>
          <select id={`${id}-difficulty`} name="difficulty" defaultValue={item?.difficulty ?? 'medium'}>
            {Object.entries(difficultyLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
      </div>
      <div className="editor-field"><Label htmlFor={`${id}-prompt`}>প্রশ্ন</Label>
        <Textarea {...field('prompt')} required maxLength={700} rows={3} value={prompt} onChange={(event) => setPrompt(event.target.value)} />
        {feedback('prompt')}
      </div>
      <div className="field-grid">
        {letters.map((letter, index) => {
          const name = `option${index}`;
          return <div className="editor-field" key={letter}><Label htmlFor={`${id}-${name}`}>বিকল্প {letter}</Label>
            <Input {...field(name)} required maxLength={250} value={options[index]} onChange={(event) => {
              setOptions(options.map((option, at) => index === at ? event.target.value : option));
            }} />
            {feedback(name)}
          </div>;
        })}
      </div>
      <div className="editor-field"><Label htmlFor={`${id}-correct`}>সঠিক উত্তর</Label>
        <select {...field('correct')} required defaultValue={item?.correct ?? ''}>
          <option value="" disabled>উত্তর বেছে নিন</option>
          {letters.map((letter, index) => <option key={letter} value={index}>{letter}</option>)}
        </select>
        {feedback('correct')}
      </div>
      <div className="editor-field"><Label htmlFor={`${id}-explanation`}>সমাধানের ব্যাখ্যা</Label>
        <Textarea {...field('explanation')} required maxLength={1400} rows={4} defaultValue={item?.explanation} />
        {feedback('explanation')}
      </div>
      <DraftSave />
    </form>
    <Sheet>
      <SheetTrigger asChild><Button type="button" className="button secondary preview-toggle">শিক্ষার্থীর পূর্বরূপ দেখুন</Button></SheetTrigger>
      <SheetContent className="staff-sheet preview-sheet" showCloseButton={false}>
        <SheetTitle>শিক্ষার্থীর পূর্বরূপ</SheetTitle>
        <SheetDescription className="sr-only">প্রশ্ন ও চারটি বিকল্প</SheetDescription>
        <div className="question-preview">{preview}</div>
        <SheetClose asChild><Button type="button" variant="outline" className="button secondary">পূর্বরূপ বন্ধ করুন</Button></SheetClose>
      </SheetContent>
    </Sheet>
    <aside className="question-preview desktop-preview" aria-label="শিক্ষার্থীর পূর্বরূপ">
      <h3>শিক্ষার্থীর পূর্বরূপ</h3>
      {preview}
    </aside>
  </div>;
}

export function MockForm({ action, questions, item }: {
  action: (data: FormData) => Promise<void>;
  questions: SelectableQuestion[];
  item?: StaffMock;
}) {
  const [selected, setSelected] = useState(item?.questionIds ?? []);
  const [search, setSearch] = useState('');
  const [announcement, setAnnouncement] = useState('');
  const [title, setTitle] = useState(item?.title ?? '');
  const [minutes, setMinutes] = useState(item ? String(item.minutes) : '');
  const [error, setError] = useState('');
  const byId = new Map(questions.map((question) => [question.id, question]));
  const normalized = search.trim().toLocaleLowerCase();
  const choices = questions.filter((question) => !selected.includes(question.id)
    && [question.prompt, question.topic, topics.find(({ id }) => id === question.topic)?.name]
      .some((value) => value?.toLocaleLowerCase().includes(normalized)));

  function reorder(id: string, offset: number) {
    const index = selected.indexOf(id);
    const next = index + offset;
    if (next < 0 || next >= selected.length) return;
    const ordered = selected.slice();
    [ordered[index], ordered[next]] = [ordered[next], ordered[index]];
    setSelected(ordered);
    setAnnouncement(`প্রশ্নটি এখন ${next + 1} নম্বরে।`);
  }

  return (
    <form className="editor-form" action={action} onSubmit={(event) => {
      if (selected.length) return;
      event.preventDefault();
      setError('অন্তত একটি প্রশ্ন বেছে নিন।');
    }}>
      {item && <><input type="hidden" name="id" value={item.id} /><input type="hidden" name="editToken" value={item.editToken} /></>}
      <label>মকের নাম<input name="title" required maxLength={140} value={title} onChange={(event) => setTitle(event.target.value)} /></label>
      <label>সময় (মিনিট)<input name="minutes" inputMode="numeric" type="number" min={1} max={180} required value={minutes} onChange={(event) => setMinutes(event.target.value)} /></label>
      <fieldset>
        <legend>প্রশ্নের সংস্করণ যোগ করুন</legend>
        <label>যোগ করার প্রশ্ন খুঁজুন<input type="search" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
        <ul className="question-picker">
          {choices.map((question) => <li key={question.id}>
            <span>{question.prompt} · {question.revision.toLocaleString('bn-BD')} · {workflowLabels[question.status]}</span>
            <button type="button" className="text-button" aria-label={`যোগ করুন: ${question.prompt} · সংস্করণ ${question.revision.toLocaleString('bn-BD')}`} disabled={selected.length >= 100}
              onClick={() => { setSelected([...selected, question.id]); setError(''); setAnnouncement('প্রশ্ন যোগ হয়েছে।'); }}>যোগ করুন</button>
          </li>)}
          {!choices.length && <li>যোগ করার মতো প্রশ্ন পাওয়া যায়নি।</li>}
        </ul>
      </fieldset>
      <fieldset>
        <legend>প্রশ্নের ক্রম</legend>
        <ol className="ordered-questions">
          {selected.map((id, index) => (
            <li key={id}>
              <input type="hidden" name="questions" value={id} />
              <span>{byId.has(id)
                ? `${byId.get(id)!.prompt} · সংস্করণ ${byId.get(id)!.revision.toLocaleString('bn-BD')}`
                : 'প্রশ্নটি এখন দেখা যাচ্ছে না।'}</span>
              <div className="row-actions">
                <button type="button" className="text-button" aria-disabled={!index} aria-label={`${index + 1} নম্বর প্রশ্ন উপরে নিন`} onClick={() => reorder(id, -1)}>উপরে</button>
                <button type="button" className="text-button" aria-disabled={index === selected.length - 1} aria-label={`${index + 1} নম্বর প্রশ্ন নিচে নিন`} onClick={() => reorder(id, 1)}>নিচে</button>
                <button type="button" className="text-button" aria-label={`${index + 1} নম্বর প্রশ্ন সরান`}
                  onClick={() => { setSelected(selected.filter((value) => value !== id)); setAnnouncement('প্রশ্ন সরানো হয়েছে।'); }}>সরান</button>
              </div>
            </li>
          ))}
        </ol>
        <p className="desk-meta" role="status">{announcement}</p>
      </fieldset>
      <details className="panel">
        <summary>শিক্ষার্থী যা দেখবেন</summary>
        <h3>{title || 'মকের নাম দিন'}</h3>
        <p>{minutes || '—'} মিনিট · {selected.length} প্রশ্ন</p>
        <ol>{selected.map((id) => {
          const question = byId.get(id);
          return <li key={id}>{question?.prompt ?? 'প্রশ্ন পাওয়া যায়নি।'}{question &&
            <ol type="A">{question.options.map((option, index) => <li key={index}>{option}</li>)}</ol>}</li>;
        })}</ol>
      </details>
      {error && <p className="notice" role="alert">{error}</p>}
      <button className="button" type="submit">খসড়া সংরক্ষণ করুন</button>
    </form>
  );
}

export function CsvImport() {
  const [state, action, pending] = useActionState(importQuestionsAction, { message: '' });
  const [selection, setSelection] = useState<{ name: string; source: string }>();
  const [error, setError] = useState('');
  const readVersion = useRef(0);
  const preview = selection && previewQuestions(selection.source);

  async function selectFile(file: File | undefined) {
    const version = ++readVersion.current;
    setSelection(undefined);
    setError('');
    if (!file) return;
    if (file.size > maxCsvBytes) { setError('CSV ফাইল ২৫৬ কিলোবাইটের মধ্যে রাখুন।'); return; }
    try {
      const source = await file.text();
      if (version === readVersion.current) setSelection({ name: file.name, source });
    } catch {
      if (version === readVersion.current) setError('CSV ফাইলটি পড়া যায়নি।');
    }
  }

  return (
    <form className="editor-form csv-import" action={action}>
      <p>UTF-8 CSV ফাইলে এই কলামগুলো দিন। সঠিক উত্তরের ঘরে A, B, C বা D লিখুন।</p>
      <code className="csv-header">{csvHeader}</code>
      <a download="question-template.csv" href={`data:text/csv;charset=utf-8,${encodeURIComponent(csvHeader + '\n')}`}>CSV টেমপ্লেট</a>
      <label>CSV ফাইল<input type="file" accept=".csv,text/csv" disabled={pending}
        onChange={(event) => void selectFile(event.target.files?.[0])} /></label>
      {selection && <input type="hidden" name="csv" value={selection.source} />}
      {error && <p role="alert" className="notice">{error}</p>}
      {state.message && <p role="alert" className="notice preserve-lines">{state.message}</p>}
      {preview && <>
        <p role="status">{selection.name} · {preview.rows.length}টি বৈধ প্রশ্ন</p>
        {!!preview.issues.length && <ul className="notice" aria-label="CSV লাইনের ভুল">
          {preview.issues.map(({ line, message }, index) => <li key={index}>লাইন {line} · {message}</li>)}
        </ul>}
        {!!preview.rows.length && <details className="panel" open><summary>আমদানির পূর্বরূপ</summary>
          <ol className="import-preview">{preview.rows.map(({ line, draft }) => <li key={line}>
            <strong>{draft.prompt}</strong> · {draft.topic} · {draft.difficulty}
            <ol type="A">{draft.options.map((option, index) => <li key={index}>{option}{index === draft.correct && ' · সঠিক'}</li>)}</ol>
            <p>{draft.explanation}</p>
          </li>)}</ol>
        </details>}
        <button className="button" type="submit" disabled={pending || !!preview.issues.length || !preview.rows.length}>
          {pending ? 'সংরক্ষণ চলছে…' : 'ব্যাচটি খসড়া হিসেবে সংরক্ষণ করুন'}
        </button>
      </>}
    </form>
  );
}
