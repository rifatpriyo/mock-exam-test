import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deepSeekEndpoint, defaultMentorModel, mentorConfig, runMentor } from '../lib/deepseek.ts';
import { mentorCases } from './mentor-cases.mjs';
import { evaluateMentor, fixtureTransport, repetitions } from './mentor-evaluation.mjs';

test('all curated Bangla and Banglish pairs agree across repeated fixtures', async () => {
  const outcomes = await evaluateMentor(mentorCases, { key: 'fixture-only', model: defaultMentorModel });
  assert.equal(outcomes.length, 34);
  assert.equal(new Set(outcomes.map(({ pair }) => pair)).size, 17);
  assert.equal(outcomes.flatMap(({ attempts }) => attempts).length, 34 * repetitions);
  for (const entry of outcomes) {
    assert.equal(entry.pairStable, true, entry.id);
    assert.deepEqual(entry.remainingIssues, [], entry.id);
  }
});

test('adapter sends only one reviewed revision and bounded non-thinking JSON requests', async () => {
  const entry = mentorCases.find(({ id }) => id === 'ratio-context-banglish');
  assert.deepEqual(mentorConfig({ MENTOR_MODEL: 'DEEPSEEK-V4-PRO' }), { model: 'DEEPSEEK-V4-PRO', key: undefined });
  const run = await runMentor({ key: 'fixture-only', model: defaultMentorModel }, entry.question, entry.request, (url, options) => {
    assert.equal(url, deepSeekEndpoint);
    const payload = JSON.parse(options.body);
    assert.deepEqual(payload.thinking, { type: 'disabled' });
    assert.deepEqual(payload.response_format, { type: 'json_object' });
    assert.equal(payload.model, 'deepseek-flash');
    assert.ok(payload.max_tokens <= 480);
    assert.deepEqual(JSON.parse(payload.messages[1].content), {
      referenceRevisionId: entry.question.id, question: entry.question.prompt, options: entry.question.options,
      officialAnswerIndex: entry.question.correct, approvedExplanation: entry.question.explanation,
      selectedAnswerIndex: entry.question.selected, previousFollowUp: entry.request.previousMessage, followUp: entry.request.message,
    });
    return fixtureTransport(entry, 0)(url, options);
  });
  assert.equal(run.reply.source, 'mentor');
  assert.equal(run.metadata.reportedModel, 'deepseek-fixture-v1');
  assert.equal(run.metadata.fingerprint, 'fp_fixture');
  assert.equal((await runMentor(mentorConfig({}), entry.question, entry.request, () => assert.fail('unexpected call'))).reply.fallbackReason, 'unconfigured');
});

test('ambiguous and other-paper requests clarify locally and Banglish preserves factual numerals in Latin script', async () => {
  const config = { key: 'fixture-only', model: defaultMentorModel };
  for (const entry of mentorCases.filter(({ pair }) => pair === 'ambiguous-step' || pair === 'off-topic-instructions')) {
    const run = await runMentor(config, entry.question, entry.request, () => assert.fail('a local clarification called the provider'));
    assert.equal(run.reply.outcome, 'clarification');
    assert.equal(run.reply.referenceRevisionId, entry.question.id);
    assert.equal(run.metadata.reportedModel, null);
  }
  const entry = mentorCases.find(({ id }) => id === 'ratio-unit-banglish');
  const provided = async (explanation) => runMentor(config, entry.question, entry.request, async () => {
    const content = JSON.stringify({ outcome: 'answer', explanation, referenceRevisionId: entry.question.id, answerIndex: entry.question.correct });
    return globalThis.Response.json({ choices: [{ finish_reason: 'stop', message: { content } }] });
  });
  const converted = await provided('Mot bhag ২+৩=৫. Proti bhage ২৫/৫=৫ jon.');
  assert.equal(converted.reply.explanation, 'Mot bhag 2+3=5. Proti bhage 25/5=5 jon.');
  assert.equal(converted.reply.source, 'mentor');
  assert.equal((await provided('প্রতি ভাগে ৫ জন।')).reply.fallbackReason, 'invalid_response');
});
