import { test, expect } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { readFile } from 'node:fs/promises';
import { Buffer } from 'node:buffer';
import { URL } from 'node:url';
import postgres from 'postgres';
import { fixturePassword } from '../local-fixtures.mjs';
import { portableFixture } from '../portable-fixture.mjs';
import { nextServer } from '../web-fixture.mjs';

const question = 'কীবোর্ড পরীক্ষা · 7 + 8 কত?';
const importedQuestion = 'আমদানি পরীক্ষা · 3 × 4 কত?';
const mock = 'কীবোর্ড পরীক্ষা · সাজানো মক';

function card(page, title) {
  return page.locator('details.content-item').filter({ has: page.locator('summary > span:first-child', { hasText: title }) });
}

async function openCard(page, title) {
  const item = card(page, title);
  await item.locator(':scope > summary').click();
  return item;
}

async function staffLogin(page, origin, email) {
  await page.goto(`${origin}/staff`);
  await page.getByLabel('ইমেইল').fill(email);
  await page.getByLabel('পাসওয়ার্ড', { exact: true }).fill(fixturePassword);
  await page.getByRole('button', { name: 'প্রবেশ করুন', exact: true }).press('Enter');
  await expect(page.getByRole('heading', { name: 'প্রশ্ন ও মক' })).toBeVisible();
}

async function transition(page, origin, title, action, note) {
  await page.goto(`${origin}/staff`);
  const item = await openCard(page, title);
  if (note) await item.getByLabel('ফেরানোর কারণ').fill(note);
  await item.getByRole('button', { name: action, exact: true }).press('Enter');
  if (action === 'প্রকাশ করুন') {
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    const trigger = item.getByRole('button', { name: action, exact: true });
    await expect(trigger).toBeFocused();
    await trigger.press('Enter');
    await dialog.getByRole('button', { name: 'প্রকাশ নিশ্চিত করুন' }).press('Enter');
  }
  const success = action === 'প্রকাশ করুন' ? 'সংস্করণটি প্রকাশিত হয়েছে।' : 'পরিবর্তন সংরক্ষিত হয়েছে।';
  await expect(page.getByRole('status').filter({ hasText: success })).toBeVisible();
}

test('edit, import, return, approve and publish a mock at a narrow viewport', async ({ browser }) => {
  const fixture = await portableFixture();
  const admin = postgres(fixture.adminDb, { max: 1 });
  let web;
  try {
    web = await nextServer(fixture);
    const { origin } = web;
    await admin`select prep.set_staff_role(${fixture.accounts.otherLearner.id}, 'editor')`;
    const editor = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const coEditor = await browser.newPage();
    const reviewer = await browser.newPage();
    await staffLogin(editor, origin, fixture.accounts.editor.email);
    await staffLogin(coEditor, origin, fixture.accounts.otherLearner.email);
    await staffLogin(reviewer, origin, fixture.accounts.reviewer.email);
    expect(await editor.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await editor.getByLabel('বিষয়, প্রশ্ন বা মক খুঁজুন').fill('reasoning');
    await editor.getByRole('button', { name: 'খুঁজুন', exact: true }).press('Enter');
    await expect(editor.getByRole('link', { name: 'বিশ্লেষণী দক্ষতা' })).toBeVisible();
    await editor.getByRole('link', { name: 'খোঁজ মুছুন' }).click();

    const auth = createClient(fixture.authUrl, fixture.publishableKey, { auth: { persistSession: false } });
    const { data, error } = await auth.auth.signInWithPassword({ email: fixture.accounts.learner.email, password: fixturePassword });
    expect(error).toBeNull();
    async function api(path, options = {}) {
      const response = await editor.request.fetch(`${origin}/api/learner${path}`, {
        headers: { Authorization: `Bearer ${data.session.access_token}` }, ...options,
      });
      expect(response.ok()).toBeTruthy();
      return response.json();
    }
    await editor.getByText('নতুন প্রশ্ন', { exact: true }).press('Enter');
    const form = editor.locator('#questions > details').first().locator('form');
    await form.getByRole('combobox', { name: 'বিষয়', exact: true }).selectOption('math');
    await form.getByLabel('প্রশ্ন', { exact: true }).fill(question);
    for (const [index, value] of ['13', '14', '15', '16'].entries()) {
      await form.getByLabel(`বিকল্প ${'ABCD'[index]}`).fill(value);
    }
    await form.getByLabel('সঠিক উত্তর').selectOption('2');
    await form.getByLabel('কঠিনতা').selectOption('easy');
    await form.getByLabel('সমাধানের ব্যাখ্যা').fill('7 এর সঙ্গে 8 যোগ করলে 15।');
    await form.getByRole('button', { name: 'খসড়া সংরক্ষণ করুন' }).press('Enter');
    await expect(card(editor, question)).toBeVisible();
    expect(await api('/questions?topic=math')).toEqual([]);
    await reviewer.reload();
    await expect(card(reviewer, question)).toHaveCount(0);

    async function editForm(page) {
      await page.goto(`${origin}/staff`);
      const item = await openCard(page, question);
      await item.getByText('খসড়া সম্পাদনা করুন', { exact: true }).click();
      return item.locator('details.nested form');
    }
    const stale = await editForm(editor);
    const fresh = await editForm(coEditor);
    await fresh.getByLabel('সমাধানের ব্যাখ্যা').fill('প্রথমে 7 + 3 = 10। বাকি 5 যোগ করলে 15।');
    await fresh.getByRole('button', { name: 'খসড়া সংরক্ষণ করুন' }).click();
    await expect(coEditor.getByText('পরিবর্তন সংরক্ষিত হয়েছে।')).toBeVisible();
    await stale.getByRole('button', { name: 'খসড়া সংরক্ষণ করুন' }).click();
    await expect(editor.getByRole('main').getByRole('alert')).toContainText('অন্য একটি ট্যাবে বা অ্যাকাউন্টে বদলেছে');

    const csv = await readFile(new URL('./fixtures/questions.csv', import.meta.url), 'utf8');
    const [, ...fixtureRows] = csv.trim().split(/\r?\n/);
    const bad = `${csv.trim()}\n${fixtureRows[0].replace(',C,easy,', ',Z,easy,')}\n`;
    await editor.getByText('CSV আমদানি', { exact: true }).click();
    const upload = editor.getByLabel('CSV ফাইল');
    await upload.setInputFiles({ name: 'invalid.csv', mimeType: 'text/csv', buffer: Buffer.from(bad) });
    await expect(editor.getByLabel('CSV লাইনের ভুল')).toContainText('লাইন 4');
    await expect(editor.getByRole('button', { name: 'ব্যাচটি খসড়া হিসেবে সংরক্ষণ করুন' })).toBeDisabled();
    await upload.setInputFiles({ name: 'questions.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
    await expect(editor.getByText(importedQuestion, { exact: true })).toBeVisible();
    await editor.getByRole('button', { name: 'ব্যাচটি খসড়া হিসেবে সংরক্ষণ করুন' }).press('Enter');
    await expect(card(editor, importedQuestion)).toBeVisible();

    await transition(editor, origin, question, 'যাচাইয়ে পাঠান');
    await transition(reviewer, origin, question, 'খসড়ায় ফেরান', 'যোগের ধাপ যাচাই করুন।');
    await editor.goto(`${origin}/staff`);
    await expect((await openCard(editor, question)).getByText('যোগের ধাপ যাচাই করুন।', { exact: false })).toBeVisible();
    await transition(editor, origin, question, 'যাচাইয়ে পাঠান');
    await transition(editor, origin, importedQuestion, 'যাচাইয়ে পাঠান');

    await editor.goto(`${origin}/staff`);
    await editor.getByText('নতুন মক', { exact: true }).click();
    await editor.getByLabel('মকের নাম').fill(mock);
    await editor.getByLabel('সময় (মিনিট)').fill('15');
    await editor.getByRole('button', { name: `যোগ করুন: ${question}` }).press('Enter');
    await editor.getByRole('button', { name: `যোগ করুন: ${importedQuestion}` }).press('Enter');
    await editor.getByRole('button', { name: '2 নম্বর প্রশ্ন উপরে নিন' }).press('Enter');
    await editor.getByText('শিক্ষার্থী যা দেখবেন', { exact: true }).click();
    await expect(editor.locator('.editor-form details[open] ol').first()).toContainText(importedQuestion);
    await editor.getByRole('button', { name: 'খসড়া সংরক্ষণ করুন', exact: true }).filter({ visible: true }).press('Enter');
    await expect(card(editor, mock)).toBeVisible();
    await transition(editor, origin, mock, 'যাচাইয়ে পাঠান');
    await reviewer.goto(`${origin}/staff`);
    await (await openCard(reviewer, mock)).getByRole('button', { name: 'অনুমোদন করুন' }).press('Enter');
    await expect(reviewer.getByRole('main').getByRole('alert')).toContainText('সব প্রশ্ন প্রকাশ করতে হবে');
    expect((await api('')).mocks).toEqual([]);

    for (const title of [question, importedQuestion]) {
      await transition(reviewer, origin, title, 'অনুমোদন করুন');
      await transition(reviewer, origin, title, 'প্রকাশ করুন');
    }
    await transition(reviewer, origin, mock, 'অনুমোদন করুন');
    await transition(reviewer, origin, mock, 'প্রকাশ করুন');
    await reviewer.goto(`${origin}/staff`);
    await expect((await openCard(reviewer, mock)).getByText(fixture.accounts.reviewer.email, { exact: false })).toBeVisible();
    const [published] = (await api('')).mocks;
    expect(published).toMatchObject({ title: mock, minutes: 15, questionCount: 2 });
    const [audit] = await admin`select published_at, published_by from prep.mock_revisions where id = ${published.id}`;
    expect(audit.published_by).toBe(fixture.accounts.reviewer.id);
    expect(audit.published_at).toBeInstanceOf(Date);
    const attempt = await api('/attempts', { method: 'POST', data: { kind: 'mock', mockId: published.id } });
    expect(attempt.questions.map(({ prompt }) => prompt)).toEqual([importedQuestion, question]);
    for (const entry of attempt.questions) expect(Object.keys(entry).sort()).toEqual(['id', 'options', 'prompt', 'topic']);
    await reviewer.getByLabel('বিষয়, প্রশ্ন বা মক খুঁজুন').fill('সাজানো মক');
    await reviewer.getByRole('button', { name: 'খুঁজুন', exact: true }).press('Enter');
    await expect(card(reviewer, mock)).toBeVisible();
    await expect(card(reviewer, question)).toHaveCount(0);

    await admin.begin(async (tx) => {
      await tx`select set_config('prep.actor_id', ${fixture.accounts.editor.id}, true)`;
      for (let index = 1; index <= 14; index++) {
        await tx`select prep.write_question(null, null, 'math', ${`পৃষ্ঠা পরীক্ষা ${index}`},
          array['1','2','3','4'], 0::smallint, '১ সঠিক।', 'easy')`;
      }
    });
    await editor.goto(`${origin}/staff?q=${encodeURIComponent('পৃষ্ঠা পরীক্ষা')}&topic=math&status=draft`);
    await expect(editor.locator('#questions details.content-item').filter({ hasText: 'পৃষ্ঠা পরীক্ষা' })).toHaveCount(12);
    await editor.getByRole('link', { name: 'পরের পৃষ্ঠা' }).click();
    await expect(editor).toHaveURL(/[?&]page=2(?:&|#|$)/);
    expect(new URL(editor.url()).searchParams.get('topic')).toBe('math');
    expect(new URL(editor.url()).searchParams.get('status')).toBe('draft');
    await expect(editor.locator('#questions details.content-item').filter({ hasText: 'পৃষ্ঠা পরীক্ষা' })).toHaveCount(2);
    await reviewer.goto(editor.url());
    await expect(reviewer.getByText('মিল পাওয়া যায়নি।').filter({ visible: true }).first()).toBeVisible();
    await expect(reviewer.locator('#questions details.content-item')).toHaveCount(0);
  } finally {
    web?.next.kill();
    await admin.end();
    await fixture.close();
  }
});

test('question editor preview, navigation and field feedback work at release widths', async ({ browser }) => {
  const fixture = await portableFixture();
  let web;
  try {
    web = await nextServer(fixture);
    const page = await browser.newPage();
    await staffLogin(page, web.origin, fixture.accounts.editor.email);
    const prompt = '২৫ শতাংশ ছাড়ের পরে একটি বইয়ের দাম ৪৫০ টাকা। বইটির মূল দাম কত ছিল?';
    for (const width of [390, 768, 1440]) {
      await page.setViewportSize({ width, height: 860 });
      await page.goto(`${web.origin}/staff`);
      if (width < 1000) {
        const menu = page.getByRole('button', { name: 'মেনু', exact: true });
        await menu.press('Enter');
        await expect(page.getByRole('dialog')).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(menu).toBeFocused();
      } else {
        await expect(page.getByRole('navigation', { name: 'কনটেন্ট', exact: true })).toBeVisible();
      }
      await page.getByText('নতুন প্রশ্ন', { exact: true }).press('Enter');
      const form = page.locator('#questions > details').first().locator('form');
      const promptField = form.getByLabel('প্রশ্ন', { exact: true });
      await form.getByRole('button', { name: 'খসড়া সংরক্ষণ করুন' }).press('Enter');
      await expect(promptField).toBeFocused();
      await expect(form.getByText('প্রশ্ন লিখুন।', { exact: true })).toBeVisible();
      await promptField.fill(prompt);
      await form.getByLabel('বিকল্প A').fill('৬০০ টাকা');
      const trigger = page.getByRole('button', { name: 'শিক্ষার্থীর পূর্বরূপ দেখুন' });
      const preview = width < 1000 ? page.getByRole('dialog', { name: 'শিক্ষার্থীর পূর্বরূপ' })
        : page.getByRole('complementary', { name: 'শিক্ষার্থীর পূর্বরূপ' });
      if (width < 1000) await trigger.press('Enter');
      await expect(preview.getByText(prompt)).toBeVisible();
      await expect(preview.getByText('৬০০ টাকা')).toBeVisible();
      expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      if (width < 1000) {
        await page.keyboard.press('Escape');
        await expect(trigger).toBeFocused();
      }
    }
  } finally {
    web?.next.kill();
    await fixture.close();
  }
});
