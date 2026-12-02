import postgres from 'postgres';

export const practiceQuestions = [
  {
    prompt: 'একটি পাঠাগারে সকাল ও বিকেলে বই ফেরত নেওয়া হয়। সকালে পাঠকেরা ২৪টি বই ফেরত দিলেন। বিকেলে কর্মীরা দেখলেন, সকালে ফেরত আসা বইয়ের অর্ধেকের সমান সংখ্যক বই আবার ফেরত এসেছে। এরপর সব বই একই তাকের তিনটি সমান ভাগে রাখা হলো। কোনো বই আলাদা করে রাখা হয়নি। প্রতিটি ভাগে কতটি বই রাখা হলো?',
    options: ['১২টি', '৮টি', '১৮টি', '৩৬টি'], explanation: 'বিকেলে ২৪ ÷ ২ = ১২টি বই এসেছে। মোট ৩৬টি বই তিন ভাগ করলে প্রতি ভাগে ১২টি থাকে।',
  },
  {
    prompt: '৪০ টাকার এক-চতুর্থাংশ কত?', options: ['১০ টাকা', '২০ টাকা', '৪ টাকা', '৩০ টাকা'],
    explanation: '৪০ কে ৪ দিয়ে ভাগ করলে ১০ টাকা হয়।',
  },
  {
    prompt: '৫, ৭ ও ৯-এর গড় কত?', options: ['৭', '৬', '৮', '২১'],
    explanation: 'তিনটি সংখ্যার যোগফল ২১। ২১ ÷ ৩ = ৭।',
  },
];

export async function seedPractice(config, mockMinutes = 5) {
  const db = postgres(config.runtimeDb, { max: 1, prepare: false });
  try {
    return await db.begin(async (tx) => {
      const actor = (person) => tx`select set_config('prep.actor_id', ${config.accounts[person].id}, true)`;
      async function publish(kind, id) {
        for (const action of ['submit', 'approve', 'publish']) {
          await actor(action === 'submit' ? 'editor' : 'reviewer');
          await tx`select prep.transition_revision(${kind}, ${id},
            (select detail.edit_token from prep.staff_revision_details() detail where detail.id = ${id} and detail.kind = ${kind}),
            ${action}, null)`;
        }
      }
      const ids = [];
      for (const question of practiceQuestions) {
        await actor('editor');
        const [{ id }] = await tx`select prep.write_question(null, null, 'math', ${question.prompt},
          ${question.options}::text[], 0::smallint, ${question.explanation}, 'easy') as id`;
        ids.push(id);
        await publish('question', id);
      }
      await actor('editor');
      const [{ id }] = await tx`select prep.write_mock(null, null, 'গণিত প্রস্তুতি মক', ${mockMinutes}::int, ${ids}::uuid[]) as id`;
      await publish('mock', id);
      return id;
    });
  } finally { await db.end(); }
}
