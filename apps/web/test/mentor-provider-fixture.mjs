const original = globalThis.fetch;
globalThis.fetch = async (resource, options) => {
  if (String(resource) !== 'https://api.deepseek.com/chat/completions') return original(resource, options);
  const auth = new globalThis.Headers(options?.headers).get('authorization');
  if (auth !== 'Bearer synthetic-provider-test') return new globalThis.Response(null, { status: 403 });
  const body = JSON.parse(options.body);
  const source = JSON.parse(body.messages[1].content);
  if (source.followUp === 'force soft fallback') return new globalThis.Response('synthetic provider error', { status: 503 });
  const privateInfo = source.followUp?.includes('@') || source.followUp?.includes('01712345678');
  const response = {
    outcome: 'answer', explanation: body.messages[0].content.includes('natural Banglish') ? 'Ei dhapta approved solution theke dekhun.' : 'পর্যালোচনার ধাপটি দেখুন।',
    referenceRevisionId: source.referenceRevisionId,
    answerIndex: privateInfo ? (source.officialAnswerIndex + 1) % 4 : source.officialAnswerIndex,
  };
  return globalThis.Response.json({ model: 'deepseek-fixture-v1', system_fingerprint: 'fp_mentor_fixture',
    choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(response) } }] });
};
