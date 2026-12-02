import { mentorMessageLimit, type MentorRequest, type ReviewedQuestion } from '@bangla-mock-prep/domain';
import { withActor } from './db';
import { approvedReply, mentorConfig, mentorPromptVersion, needsClarification, runMentor, type MentorRun } from './deepseek';
import { HttpError } from './http';

export function parseMentorRequest(input: Record<string, unknown>): MentorRequest {
  const { language } = input;
  if (language !== 'bangla' && language !== 'banglish') throw new HttpError(400, 'Choose Bangla or Banglish.');
  function followUp(data: unknown) {
    if (data === undefined || data === '') return undefined;
    if (typeof data !== 'string' || data.length > mentorMessageLimit) throw new HttpError(400, 'Follow-up is too long or invalid.');
    return data.trim()
      .replace(/\b[\w.+-]+@[\w.-]+\.\w+\b/g, '[email]')
      .replace(/(?:\+?88[\s-]?)?01[3-9][\s-]?\d{4}[\s-]?\d{4}\b/g, '[phone]') || undefined;
  }
  return { language, message: followUp(input.message), previousMessage: followUp(input.previousMessage) };
}

export async function explain(userId: string, question: ReviewedQuestion, request: MentorRequest) {
  const config = mentorConfig(process.env);
  const allowance = config.key && !needsClarification(request) && await withActor(userId, async (tx) => tx`
    insert into prep.mentor_usage (user_id, hour, requests)
    values (${userId}, date_trunc('hour', now()), 1)
    on conflict (user_id, hour) do update set requests = prep.mentor_usage.requests + 1
    where prep.mentor_usage.requests < 10
    returning requests
  `);
  const run: MentorRun = allowance && allowance.length === 0
    ? {
        reply: approvedReply(question, 'rate_limit'),
        metadata: { model: config.model, reportedModel: null, fingerprint: null, promptVersion: mentorPromptVersion, latencyMs: 0 },
      }
    : await runMentor(config, question, request);
  const { model, reportedModel, fingerprint, promptVersion, latencyMs } = run.metadata;
  const { outcome } = run.reply;
  const fallbackReason = run.reply.outcome === 'answer' ? run.reply.fallbackReason ?? null : null;
  await withActor(userId, (tx) => tx`
    insert into prep_private.mentor_events (model, reported_model, fingerprint, prompt_version, latency_ms, outcome, fallback_reason)
    values (${model}, ${reportedModel}, ${fingerprint}, ${promptVersion}, ${latencyMs}, ${outcome}, ${fallbackReason})
  `).catch(() => {
    console.warn('Mentor metrics insert failed', { model, reportedModel, fingerprint, promptVersion, latencyMs, outcome, fallbackReason });
  });
  return run.reply;
}
