# To Be Done

A clean personal organizer for things to do and things to buy. One Expo codebase runs on the web, iOS, and Android.

## Run locally

```sh
npm install
npm run web       # browser
npm start         # Expo; scan the QR code for iOS or Android
```

Run the sync logic tests with `npm test`, and the type check with `npm run typecheck`.

The app icon, Android adaptive foreground, Apple home screen icon, browser favicon, and PWA icons share one design. Regenerate them on Windows with `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/generate-icons.ps1`, then run `npm run build:web` to refresh the exported favicon.

### Install it on a phone now

Open [tbd.ratn.fyi](https://tbd.ratn.fyi) on your phone while signed in.

- **Android:** in Chrome, tap the **Install** prompt on the page (or ⋮ → **Install app**).
- **iPhone:** open the page in Safari, tap **Share**, then **Add to Home Screen**.

This adds the website as a home screen app with its own icon and full-screen view. Your account and synced list work the same way.

### Download a native app build

The project also has native Android and iOS targets. To create an Android APK you can download and install directly, sign in to Expo and run:

```sh
npx eas-cli login
npx eas-cli build --platform android --profile preview
```

Expo returns an install link when the build finishes. For an iPhone install, Apple requires an Apple Developer account and registered test device for an internal IPA; public App Store and Google Play releases require their respective developer accounts and store review. Set the same `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` in the EAS build environment before creating native builds. Never use a Supabase service-role key in the app.

## Accounts and cloud database

The app supports email/password sign-up and sign-in, email confirmation, sign-out, forgot-password emails, and password reset. Passwords are handled by Supabase Auth and are never stored in the app database. Each account sees only its own tasks and purchases through row-level security (RLS).

The schema has been applied to the Supabase project currently configured in the local `.env`; its REST endpoint now returns the expected empty `entries` table. The setup below is for connecting another project or rebuilding this one.

To connect a Supabase project:

1. Copy `.env.example` to `.env` and fill in the project URL and **anon/publishable** key. Never put a service-role key in an `EXPO_PUBLIC_` variable.
2. Run [`supabase/schema.sql`](supabase/schema.sql) in the Supabase SQL editor. It creates `public.entries`, enables RLS, and adds authenticated-user policies.
3. In Supabase Authentication URL Configuration, allow the web app origin (for local development, `http://localhost:8081`) and the native callback `tobedone://auth/callback`. Add your production website origin before release.
4. Set the desired email confirmation behavior and configure SMTP for production password and confirmation emails. The built-in email service is intended for development and may be rate-limited.
5. Restart Expo after changing `.env` so the public variables are loaded.

Every add, complete, and delete is saved on the device first, then queued in a per-user outbox and sent to Supabase in order. If the connection drops, the queue waits and retries with backoff, and retries again when the app returns to the foreground or the browser comes back online. Unsynced changes stay visible and survive reloads, and they are never overwritten by a stale fetch. Deletes can be undone for a few seconds. The status pill shows Synced, Offline, or the number of changes still waiting.

For the web deployment on the Docker VPS, run `npm run build:web`, then follow [deploy/README.md](deploy/README.md). The web build includes an installable home screen manifest and app icons. The web container serves only the static export; authentication and data stay on the configured Supabase project. Its Auth Site URL is `https://tbd.ratn.fyi`, with redirect URLs for the production web origin, `http://localhost:8081`, and `tobedone://auth/callback`. Configure those values on any other Supabase project you use. Production confirmation and password-reset email delivery may require a custom SMTP provider.

## What is included

- Work tasks and purchase lists
- Due labels, notes/categories, complete and delete actions
- Search and type/status filters
- Responsive web layout and mobile bottom navigation
- User accounts, email confirmation, password recovery, and sign-out
- Per-user cloud sync with row-level security and a user-specific local cache
