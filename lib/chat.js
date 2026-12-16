'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { getSupabase } from './supabase';
import { resizeImage } from './upload';

// Poruke (SQL 018): pomoćne funkcije za chat između vežbača i trenera

// broj nepročitanih poruka — za značku na „Poruke” (donja traka, meni avatara)
export function useUnreadMessages(userId) {
  const [count, setCount] = useState(0);
  const pathname = usePathname();

  useEffect(() => {
    if (!userId) {
      setCount(0);
      return undefined;
    }
    const supabase = getSupabase();
    let alive = true;
    const load = () =>
      supabase.rpc('unread_messages').then(
        ({ data }) => alive && setCount(typeof data === 'number' ? data : 0),
        () => {}
      );
    load();
    // svaka nova poruka menja red u conversations (poslednja poruka / pročitano)
    const channel = supabase
      .channel(`unread-${userId}-${Math.random().toString(36).slice(2, 8)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'conversations' }, load)
      .subscribe();
    const onVisible = () => document.visibilityState === 'visible' && load();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('fitmapa:poruke-procitane', load);
    return () => {
      alive = false;
      supabase.removeChannel(channel);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('fitmapa:poruke-procitane', load);
    };
  }, [userId, pathname]);

  return count;
}

// slika u poruci: smanji, pa otpremi u privatno skladište "chat" (<razgovor>/<ime>.jpg)
export async function uploadChatImage(conversationId, file) {
  const blob = await resizeImage(file, 1600, 0.85);
  const path = `${conversationId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
  const { error } = await getSupabase().storage.from('chat').upload(path, blob, { contentType: 'image/jpeg', upsert: false });
  if (error) throw error;
  return path;
}

// privremeni link do slike (skladište je privatno, link važi sat vremena)
const urlCache = new Map();
export async function chatImageUrl(path) {
  const hit = urlCache.get(path);
  if (hit && hit.until > Date.now()) return hit.url;
  const { data, error } = await getSupabase().storage.from('chat').createSignedUrl(path, 3600);
  if (error || !data?.signedUrl) return null;
  urlCache.set(path, { url: data.signedUrl, until: Date.now() + 50 * 60 * 1000 });
  return data.signedUrl;
}
