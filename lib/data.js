import { getSupabase } from './supabase';

const TRAINER_FIELDS =
  'id, is_published, is_approved, avatar_url, specialties, price_per_session, years_experience, bio, profiles!trainers_id_fkey(full_name), trainer_gyms(gyms(id, name))';

// Učitava objavljene trenere (svi ili samo iz jedne teretane) + prvi slobodan termin
export async function loadTrainers({ gymId } = {}) {
  const supabase = getSupabase();
  let list;
  if (gymId) {
    const { data } = await supabase.from('trainer_gyms').select(`trainers(${TRAINER_FIELDS})`).eq('gym_id', gymId);
    list = (data || []).map((r) => r.trainers).filter(Boolean);
  } else {
    const { data } = await supabase.from('trainers').select(TRAINER_FIELDS).eq('is_published', true);
    list = data || [];
  }
  // samo objavljeni i odobreni treneri (trener i admin bi inače videli i sebe/neodobrene)
  list = list.filter((t) => t.is_published && t.is_approved);
  if (list.length === 0) return [];

  let q = supabase
    .from('slots')
    .select('trainer_id, starts_at')
    .in('trainer_id', list.map((t) => t.id))
    .eq('status', 'open')
    .gt('starts_at', new Date().toISOString())
    .order('starts_at')
    .limit(500);
  if (gymId) q = q.eq('gym_id', gymId);
  const { data: slots } = await q;

  return list
    .map((t) => ({
      ...t,
      name: t.profiles?.full_name || 'Trener',
      gyms: (t.trainer_gyms || []).map((tg) => tg.gyms).filter(Boolean),
      nextSlot: (slots || []).find((s) => s.trainer_id === t.id)?.starts_at || null,
      freeCount: (slots || []).filter((s) => s.trainer_id === t.id).length,
    }))
    .sort((a, b) => (b.freeCount > 0) - (a.freeCount > 0) || a.name.localeCompare(b.name, 'sr'));
}

// photos = galerija (SQL 012). Dok SQL nije pokrenut koristi se GYM_FIELDS_BASIC.
export const GYM_FIELDS_BASIC = 'id, name, address, lat, lng, image_url, opening_hours, membership, price_list_url, created_by';
export const GYM_FIELDS = `${GYM_FIELDS_BASIC}, photos`;

// slajder teretana ispod mape (telefon) → mapa priđe pinu te teretane
export const FOCUS_GYM_EVENT = 'fitmapa-focus-gym';

// Učitavanje teretana sa galerijom; ako kolona photos još ne postoji (SQL 012 nije pokrenut) — bez nje.
// run = (fields) => upit, npr. (f) => supabase.from('gyms').select(f).eq('id', id).maybeSingle()
export async function withGymFields(run) {
  const r = await run(GYM_FIELDS);
  if (r.error && /photos/.test(r.error.message || '')) return run(GYM_FIELDS_BASIC);
  return r;
}
