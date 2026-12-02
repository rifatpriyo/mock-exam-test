import { useRef, useState } from 'react';
import { Keyboard, StyleSheet, TextInput, View } from 'react-native';
import { mentorMessageLimit, type MentorLanguage, type MentorReply, type MentorRequest } from '@bangla-mock-prep/domain';
import { getExplanation } from './learner';
import { Button, color, Copy, fonts, LearnerStatus, styles } from './ui';

export function MentorPanel({ attemptId, questionId }: { attemptId: string; questionId: string }) {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState('');
  const [focused, setFocused] = useState(false);
  const [loading, setLoading] = useState(false);
  const [answer, setAnswer] = useState<MentorReply>();
  const [error, setError] = useState<unknown>(null);
  const lastRequest = useRef<MentorRequest | null>(null);
  const previousMessage = useRef<string | undefined>(undefined);
  const inFlight = useRef(false);
  const reason = answer?.outcome === 'answer' ? answer.fallbackReason : undefined;

  async function ask(request: MentorRequest) {
    if (inFlight.current) return;
    inFlight.current = true;
    setLoading(true);
    setError(null);
    lastRequest.current = request;
    Keyboard.dismiss();
    try {
      const reply = await getExplanation(attemptId, questionId, request);
      setAnswer(reply);
      if (reply.source === 'mentor' && request.message) {
        previousMessage.current = request.message;
        setMessage('');
      }
    } catch (failure) {
      setError(failure);
    } finally {
      inFlight.current = false;
      setLoading(false);
    }
  }

  function send(language: MentorLanguage) {
    void ask({ language, message: message.trim() || undefined, previousMessage: previousMessage.current });
  }

  function retry() {
    if (lastRequest.current) void ask(lastRequest.current);
  }

  if (!open) return <Button title="এই প্রশ্ন নিয়ে মেন্টরকে জিজ্ঞেস করুন" onPress={() => setOpen(true)} secondary />;
  return <View style={panel.container}>
    <Copy tone="heading">মেন্টরকে জিজ্ঞেস করুন</Copy>
    <Copy tone="muted">এই প্রশ্নের কোন অংশ বুঝতে চান?</Copy>
    <TextInput accessibilityLabel="এই প্রশ্ন নিয়ে আপনার জিজ্ঞাসা" placeholder="যেমন, এখানে ৪ দিয়ে ভাগ করলাম কেন?"
      placeholderTextColor={color.muted} value={message} onChangeText={setMessage} maxLength={mentorMessageLimit}
      multiline returnKeyType="done" submitBehavior="blurAndSubmit" editable={!loading}
      onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      style={[panel.input, focused && styles.focus]} />
    <Copy tone="muted">সাধারণ ব্যাখ্যার জন্য ঘরটি খালি রাখতে পারেন।</Copy>
    <View style={panel.actions}>
      <Button title="বাংলায় জিজ্ঞেস করুন" onPress={() => send('bangla')} disabled={loading} />
      <Button title="Banglish-এ জিজ্ঞেস করুন" onPress={() => send('banglish')} secondary disabled={loading} />
    </View>
    {loading && <Copy tone="muted" accessibilityLiveRegion="polite">মেন্টরের উত্তর আসছে…</Copy>}
    <LearnerStatus busy={loading} failure={error} retry={retry} />
    {answer && <View style={panel.reply}>
      <Copy tone="label">{answer.source === 'approved' ? 'অনুমোদিত ব্যাখ্যা' : answer.outcome === 'clarification' ? 'প্রশ্নটি আরেকটু স্পষ্ট করুন' : 'মেন্টরের ব্যাখ্যা'}</Copy>
      <Copy accessibilityLiveRegion="polite">{answer.explanation}</Copy>
      {reason && <Copy tone="muted">{reason === 'rate_limit' ? 'এই ঘণ্টার সীমা শেষ হয়েছে। পরের ঘণ্টায় আবার চেষ্টা করুন।'
        : reason === 'unconfigured' ? 'মেন্টর এখন চালু নেই। পরে আবার চেষ্টা করুন।'
        : 'মেন্টরের ব্যাখ্যা যাচাই করা যায়নি। আবার চেষ্টা করতে পারেন।'}</Copy>}
      {reason && reason !== 'rate_limit' && reason !== 'unconfigured' && <Button title="মেন্টরকে আবার জিজ্ঞেস করুন" onPress={retry} secondary disabled={loading} />}
    </View>}
    <Button title="মেন্টর বন্ধ করুন" onPress={() => { Keyboard.dismiss(); setOpen(false); }} secondary />
  </View>;
}

const panel = StyleSheet.create({
  container: { gap: 9, paddingTop: 10, borderTopWidth: 1, borderColor: color.line },
  input: { minHeight: 60, color: color.ink, fontFamily: fonts.regular, fontSize: 16, textAlignVertical: 'top',
    padding: 10, borderRadius: 8, borderWidth: 1, borderColor: color.line },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 9 },
  reply: { padding: 12, borderRadius: 8, backgroundColor: color.soft, gap: 5 },
});
