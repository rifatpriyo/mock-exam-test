'use client';

import { useEffect, useState } from 'react';

export function ConfirmationMessage({ emailFlowsEnabled }: { emailFlowsEnabled: boolean }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const fragment = new URLSearchParams(window.location.hash.slice(1));
    const query = new URLSearchParams(window.location.search);
    setFailed(fragment.has('error') || query.has('error'));
    window.history.replaceState(null, '', window.location.pathname);
  }, []);
  if (!emailFlowsEnabled) return <p role="status">এই সংস্করণে ইমেইল নিশ্চিত করতে হয় না। অ্যাপে ফিরে প্রবেশ করুন।</p>;
  return <p role="status">{failed
    ? 'লিংকটি আর কাজ করছে না। অ্যাপে ফিরে ইমেইল যাচাই করুন বা সহায়তায় যোগাযোগ করুন।'
    : 'Bangla Mock Prep অ্যাপে ফিরে আপনার ইমেইল ও পাসওয়ার্ড দিয়ে প্রবেশ করুন।'}</p>;
}
