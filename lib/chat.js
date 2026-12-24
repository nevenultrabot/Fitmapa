'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { getSupabase } from './supabase';
import { resizeImage } from './upload';
import { decryptBlob, encryptBlob, syncWaiting } from './e2e';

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
    const load = () => {
      syncWaiting(userId); // poruke koje su čekale da druga strana uključi Poruke
      return supabase.rpc('unread_messages').then(
        ({ data }) => alive && setCount(typeof data === 'number' ? data : 0),
        () => {}
      );
    };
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

// slika u poruci: smanji, ŠIFRUJ, pa otpremi u privatno skladište "chat" (<razgovor>/<ime>.bin).
// Vraća { path, key, iv, type } — to putuje unutar šifrovane poruke, pa server ne može da otvori sliku.
export async function uploadChatImage(conversationId, file) {
  const { file: sealed, secret } = await encryptBlob(await resizeImage(file, 1600, 0.85));
  const path = `${conversationId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.bin`;
  const { error } = await getSupabase().storage.from('chat').upload(path, sealed, { contentType: 'application/octet-stream', upsert: false });
  if (error) throw error;
  return { path, ...secret };
}

// preuzmi i otključaj sliku (na uređaju); link važi dok je stranica otvorena
const urlCache = new Map();
export function chatImageUrl(image) {
  if (!urlCache.has(image.path)) {
    const job = (async () => {
      const { data, error } = await getSupabase().storage.from('chat').download(image.path);
      if (error) throw error;
      return URL.createObjectURL(await decryptBlob(data, image));
    })();
    job.catch(() => urlCache.delete(image.path)); // neuspeh se ne pamti
    urlCache.set(image.path, job);
  }
  return urlCache.get(image.path);
}
