import { getSupabase } from './supabase';
import { tr } from './lang';

const MAX_MB = 25; // original pre smanjivanja

// Smanjuje sliku i pretvara u JPEG (telefonske slike su često > 5 MB)
// Uvek je ponovo iscrta: tako otpadnu lokacija i ostali skriveni podaci iz fotografije. Ako fajl nije slika, odbija ga.
export async function resizeImage(file, maxSize = 1600, quality = 0.85) {
  if (file.size > MAX_MB * 1024 * 1024) throw new Error(tr(`Slika je veća od ${MAX_MB} MB.`, `The photo is larger than ${MAX_MB} MB.`));
  let blob = null;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
  } catch {}
  if (!blob) throw new Error(tr('Ovaj fajl ne može da se otvori kao slika. Probaj JPG ili PNG.', 'This file can’t be opened as a photo. Try JPG or PNG.'));
  return blob;
}

// Otprema sliku u skladište "photos" (folder korisnika) i vraća javni link
export async function uploadPhoto(userId, file, { maxSize = 1600, quality = 0.85 } = {}) {
  const blob = await resizeImage(file, maxSize, quality);
  const path = `${userId}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.jpg`;
  const storage = getSupabase().storage.from('photos');
  const { error } = await storage.upload(path, blob, { contentType: 'image/jpeg', upsert: false });
  if (error) throw error;
  return storage.getPublicUrl(path).data.publicUrl;
}
