# FitMapa

**Gyms and personal trainers in Novi Sad, Serbia, on one map.**

[Live site](https://fitmapa.vercel.app) · Web app and installable PWA · Serbian and English

FitMapa connects people who train with personal trainers. Find a gym on the map, see who trains there, pick a free time slot and book it, without phone calls or back-and-forth messages.

> The project is in active development. Some gyms and trainers on the live site are demo data.

## Features

**For clients**
- Map and searchable list of gyms, with photos, opening hours and trainers
- Trainer profiles with free slots up to four weeks ahead
- Booking and cancelling, with upcoming and past sessions in one place
- Private chat with trainers

**For trainers**
- Slots are created automatically by default, so trainers only block the time they don't work
- Accept or decline requests, and see all clients in one list
- Mark sessions as paid or owed, and export session history to CSV
- Push notifications for new bookings, cancellations and messages

**For admins**
- Trainer approval, gym management and chat key resets

## End-to-end encrypted chat

Messages and images are encrypted in the browser with the Web Crypto API. The database only stores ciphertext.

1. Each account has an ECDH P-256 key pair. The private key is kept on the device as a non-extractable key in IndexedDB.
2. Both sides derive the same conversation key: ECDH, then HKDF-SHA-256, then AES-GCM 256.
3. Sender, recipient and conversation are bound to each message as authenticated data, so a stored message can't be moved or reassigned unnoticed.
4. A backup of the private key is stored encrypted with a 28-character recovery code (140 bits) that never leaves the user's device.

**Known limits:** the server still sees who writes to whom, when, and whether a message is text, a link or an image. There is no forward secrecy, so a stolen private key exposes past messages. The recovery code is also kept on the device so the user can view it again. As with any web app, users trust the code that the site serves.

The code is in [`lib/e2e.js`](lib/e2e.js) and [`supabase/019_sifrovane_poruke.sql`](supabase/019_sifrovane_poruke.sql).

## Tech stack

| Area | Technology |
|---|---|
| Frontend | Next.js 16 (App Router), React 19, plain CSS |
| Map | MapLibre GL with OpenFreeMap tiles |
| Backend | Supabase: Postgres, Auth, Realtime, Storage, Edge Functions |
| Access control | Row Level Security and Postgres functions |
| Notifications | Web Push (VAPID) from an Edge Function |
| Hosting | Vercel |

## Project structure

```
app/          pages (App Router)
components/   UI components
lib/          Supabase client, encryption, push, translations, helpers
public/       PWA manifest, service worker, icons
supabase/     database schema, numbered migrations, Edge Functions
```

## Running locally

You need Node.js 20.9 or newer and a Supabase project.

```bash
git clone https://github.com/nevenultrabot/Fitmapa.git
cd Fitmapa
npm install
cp .env.example .env.local
npm run dev
```

1. Fill in `.env.local` with your Supabase URL and public (anon or publishable) key. Never use the `service_role` key there.
2. In the Supabase SQL editor, run `supabase/schema.sql`, then the numbered files in order.
3. For push notifications, generate your own VAPID key pair, deploy `supabase/functions/push-notify`, and set `VAPID_PRIVATE_KEY` as a function secret. Replace the project URL and public key used in the code with your own.

Code comments and migration names are in Serbian.

## How it was built

I designed the product, made the decisions and tested it. The code was written with AI assistance (Claude).
