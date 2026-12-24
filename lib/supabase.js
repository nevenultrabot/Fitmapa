import { createClient } from '@supabase/supabase-js';
import { getLang, tr } from './lang';

let client = null;

// "Zapamti me": prijava ostaje sačuvana na uređaju (localStorage) i posle zatvaranja
// pregledača/aplikacije. Bez kvačice važi samo dok je pregledač otvoren (sessionStorage).
const REMEMBER_KEY = 'gymby-remember';

export function setRememberMe(on) {
  try {
    localStorage.setItem(REMEMBER_KEY, on ? '1' : '0');
  } catch {}
}

export function getRememberMe() {
  try {
    return localStorage.getItem(REMEMBER_KEY) !== '0';
  } catch {
    return true;
  }
}

const authStorage = {
  getItem(key) {
    try {
      return localStorage.getItem(key) ?? sessionStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem(key, value) {
    try {
      if (getRememberMe()) {
        localStorage.setItem(key, value);
        sessionStorage.removeItem(key);
      } else {
        sessionStorage.setItem(key, value);
        localStorage.removeItem(key);
      }
    } catch {}
  },
  removeItem(key) {
    try {
      localStorage.removeItem(key);
      sessionStorage.removeItem(key);
    } catch {}
  },
};

// Supabase klijent se pravi tek kad zatreba (u pregledaču), da build na Vercelu ne bi pao.
export function getSupabase() {
  if (client) return client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  // Prihvata bilo koje od uobičajenih imena (i ona koja pravi Vercel–Supabase integracija)
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    throw new Error(
      'Nedostaju NEXT_PUBLIC_SUPABASE_URL i NEXT_PUBLIC_SUPABASE_KEY. Dodaj ih u Vercel → Settings → Environment Variables.'
    );
  }
  client = createClient(url, key, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storage: authStorage },
  });
  return client;
}

// Pretvara grešku iz baze u poruku za korisnika.
// Poruke iz baze stižu na srpskom — za engleski jezik ih prevodimo ovde.
const DB_MESSAGES_EN = {
  'Samo treneri mogu da menjaju način pravljenja termina.': 'Only trainers can change how slots are created.',
  'Nepoznat način pravljenja termina.': 'Unknown slot mode.',
  'Termine možeš da praviš najviše mesec dana unapred.': 'You can create slots at most one month ahead.',
  'Moraš biti prijavljen.': 'You need to be signed in.',
  'Nepoznat jezik.': 'Unknown language.',
  'Samo administrator može da odobrava teretane.': 'Only an administrator can approve gyms.',
  'Samo administrator može da odobrava trenere.': 'Only an administrator can approve trainers.',
  'Imate previše zakazanih termina. Otkažite neki pre nego što zakažete novi.':
    'You have too many booked sessions. Cancel one before booking a new one.',
  'Morate biti prijavljeni da biste zakazali termin.': 'You need to sign in to book a session.',
  'Ovaj termin više nije slobodan.': 'This time slot is no longer available.',
  'Ovaj trener trenutno ne prima rezervacije.': 'This trainer is not taking bookings right now.',
  'Trener ne radi u toj teretani.': 'The trainer does not work at that gym.',
  'Trening u drugoj teretani može da se zatraži najkasnije 2 sata pre početka.':
    'A session at another gym can be requested no later than 2 hours before it starts.',
  'Rezervacija nije pronađena ili je već otkazana.': 'Booking not found or already cancelled.',
  'Termin je već počeo ili prošao, ne može se otkazati.': 'The session has already started or passed and cannot be cancelled.',
  'Izaberi bar jedan dan.': 'Choose at least one day.',
  'Kraj radnog vremena mora biti posle početka.': 'The end time must be after the start time.',
  'Prvo u profilu dodaj ovu teretanu kao mesto gde radiš.': 'First add this gym to your profile as a place where you work.',
  'Samo treneri mogu da prave termine.': 'Only trainers can create time slots.',
  'Trajanje termina mora biti između 15 i 240 minuta.': 'A session must last between 15 and 240 minutes.',
  'Morate biti prijavljeni.': 'You need to sign in.',
  'Samo vežbači mogu da dodaju trenera.': 'Only clients can add a trainer.',
  'Trener nije pronađen.': 'Trainer not found.',
  'Zahtev je istekao.': 'The request has expired.',
  'Zahtev nije pronađen ili je već rešen.': 'Request not found or already handled.',
  'Zahtev nije pronađen.': 'Request not found.',
  'Nepoznata oznaka.': 'Unknown label.',
  'Ovaj trening nije tvoj.': 'This session is not yours.',
  'Nepoznat status.': 'Unknown status.',
  'Prvo dodaj ovu teretanu u svoje teretane.': 'First add this gym to your gyms.',
  'Termin nije pronađen ili je već zauzet.': 'Time slot not found or already taken.',
};

export function errorMessage(error) {
  if (!error) return '';
  const msg = error.message || String(error);
  if (msg.includes('Invalid login credentials')) return tr('Pogrešan email ili lozinka.', 'Wrong email or password.');
  if (msg.includes('Email not confirmed'))
    return tr('Potvrdi email adresu (proveri inbox), pa se prijavi.', 'Confirm your email address (check your inbox), then sign in.');
  if (msg.includes('User already registered'))
    return tr('Nalog sa ovim emailom već postoji. Prijavi se.', 'An account with this email already exists. Sign in.');
  if (msg.includes('Password should be')) return tr('Lozinka mora imati najmanje 8 znakova.', 'The password must have at least 8 characters.');
  if (msg.includes('rate limit') || msg.includes('only request this after'))
    return tr('Previše pokušaja. Sačekaj minut, pa pokušaj ponovo.', 'Too many attempts. Wait a minute and try again.');
  if (msg.includes('New password should be different'))
    return tr('Nova lozinka mora biti drugačija od stare.', 'The new password must be different from the old one.');
  if (msg.includes('stale_key') || msg.includes('no_key') || msg.includes('key_exists'))
    return tr('Ključ za poruke je promenjen. Osveži stranicu i pokušaj ponovo.', 'The message key has changed. Refresh the page and try again.');
  if (msg.includes('not_allowed')) return tr('Nemaš dozvolu za ovo.', 'You are not allowed to do this.');
  if (getLang() === 'en' && DB_MESSAGES_EN[msg]) return DB_MESSAGES_EN[msg];
  return msg;
}
