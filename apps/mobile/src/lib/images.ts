import * as ImagePicker from 'expo-image-picker';
import { useEffect, useState } from 'react';

import { supabase } from './supabase';

const BUCKET = 'attachments';

export type PickedImage = { uri: string; mimeType: string };

/** Otvorí galériu (na webe výber súboru) a vráti vybraný obrázok, alebo null. */
export async function pickImage(): Promise<PickedImage | null> {
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.6 });
  if (res.canceled || !res.assets[0]) return null;
  const a = res.assets[0];
  return { uri: a.uri, mimeType: a.mimeType ?? 'image/jpeg' };
}

function randomId(): string {
  const c = globalThis.crypto as Crypto | undefined;
  if (c?.randomUUID) return c.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

const EXT: Record<string, string> = { 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/heic': 'heic' };

/** Nahrá obrázok do priečinka rodiny a vráti jeho cestu (ukladá sa do stĺpca image_path). */
export async function uploadImage(familyId: string, img: PickedImage): Promise<string> {
  const path = `${familyId}/${randomId()}.${EXT[img.mimeType] ?? 'jpg'}`;
  const body = await (await fetch(img.uri)).arrayBuffer();
  const { error } = await supabase.storage.from(BUCKET).upload(path, body, { contentType: img.mimeType });
  if (error) throw new Error(error.message);
  return path;
}

/** Zmaže obrázok; chyba sa ignoruje (napr. súbor už neexistuje). */
export async function removeImage(path: string | null | undefined): Promise<void> {
  if (path) await supabase.storage.from(BUCKET).remove([path]);
}

const cache = new Map<string, { url: string; until: number }>();

/** Podpísaná adresa súkromného obrázka (platí hodinu, uchováva sa v pamäti). */
export function useImageUrl(path: string | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(() => {
    const hit = path ? cache.get(path) : undefined;
    return hit && hit.until > Date.now() ? hit.url : null;
  });
  useEffect(() => {
    if (!path) return;
    const hit = cache.get(path);
    if (hit && hit.until > Date.now()) return;
    let active = true;
    supabase.storage
      .from(BUCKET)
      .createSignedUrl(path, 3600)
      .then(({ data }) => {
        if (!data?.signedUrl) return;
        cache.set(path, { url: data.signedUrl, until: Date.now() + 50 * 60 * 1000 });
        if (active) setUrl(data.signedUrl);
      });
    return () => {
      active = false;
    };
  }, [path]);
  return path ? url ?? cache.get(path)?.url ?? null : null;
}
