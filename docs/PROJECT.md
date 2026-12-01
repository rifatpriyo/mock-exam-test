# Bangla Mock Prep

Bangla Mock Prep helps Bangladeshi job-exam candidates practice in Bangla, take timed mock exams, and learn from their results. The first release targets Android. Staff use a web content desk to write, check, and publish question banks and mocks.

## First-release scope

| User | Flow |
| --- | --- |
| Learner | Create an email and password account, confirm the email, and sign in on Android. |
| Learner | Pick Bangla, mathematics, or English. Practice with up to ten published questions and submit at your own pace. |
| Learner | Pick a published mock, answer before its deadline, and submit. Reopen a running attempt after closing or backgrounding the app. |
| Learner | Review wrong and unanswered questions with the correct choice and editorial explanation. Request an AI explanation in Bangla or Banglish. |
| Learner | See completed attempts, overall accuracy, and topic-level results. Reopen earlier reviews from progress. |
| Staff | Sign in with a provisioned staff account. Create or edit question and mock drafts, send them for review, return or approve them, and publish approved content. |

Future work includes iOS, payments, competitive rankings, and full offline catalogs or scored submissions. The sample mode demonstrates the learner experience with six original questions and one five-minute mock. It runs locally without an account and stores results on the device.

## Stack and decisions

| Decision | Implementation |
| --- | --- |
| One backend and one database | The Next.js App Router serves the content desk and learner API. Supabase Auth handles identities and Supabase PostgreSQL holds all shared application data. |
| Android UI | Expo SDK 58, Expo Router, React Native, and TypeScript in `apps/mobile`. Expo SecureStore holds the Android auth session. Expo SQLite holds account-scoped attempt recovery data. |
| Web UI and API | Next.js 15 and TypeScript in `apps/web`. `GET /api/health` checks that the app and shared topic contract load without credentials. |
| Shared rules | `packages/domain` defines topics, answer and attempt contracts, scoring, review, progress, and editorial transitions. Both apps consume the same workspace package. |
| Dependency policy | Workspace manifests pin direct dependencies, and the root lockfile drives clean installs. The root overrides pin patched PostCSS and Expo fingerprint dependencies. |
| Data access | The server verifies Supabase Auth on protected requests and scopes learners by user ID. Staff authorization uses server-managed `app_metadata.role`. The private `prep` schema is accessible to a restricted database role used by Next.js. |
| Content lifecycle | Draft → in review → reviewed → published. A reviewer can return content to draft. Published records are immutable through the desk. Mocks use published questions, and each attempt snapshots its questions and answer key on the server. |
| Timing and recovery | The server sets a mock deadline and scores answers it received before that deadline. The app saves each selection in SQLite before showing it as selected and retries pending answers. Late submissions can retrieve the score for answers already received. Each learner can have one open attempt. |
| Mentor | The Next.js API sends the reviewed question, selected choice, answer key, and editorial explanation to a configured OpenAI-compatible provider. Requests are limited to the learner's own missed questions and ten requests per account per hour. The editorial explanation remains available when AI is unavailable. |
| Visual direction | Warm paper, dark ink, evergreen for primary actions, and bundled Noto Sans Bengali. Use clear headings, spaced choices, visible keyboard focus, and Bangla next-action copy. |

## Windows PowerShell development

Use Node.js 22.22.0 and npm 10.9.0. Run these checks from the repository root.

```powershell
npm.cmd ci
npm.cmd run lint
npm.cmd run typecheck
npm.cmd test
npm.cmd run build:web
npm.cmd run bundle:android
```

Start the web app, then check the HTTP endpoint in another PowerShell tab.

```powershell
npm.cmd run dev:web
```

```powershell
Invoke-RestMethod -Uri http://localhost:3000/api/health
```

Open an Android emulator in Android Studio. Install Expo Go for SDK 58 and start Metro from the repository root. [Expo Go for the Android emulator](https://expo.dev/go)

```powershell
$env:ANDROID_HOME = Join-Path $env:LOCALAPPDATA 'Android\Sdk'
$env:Path = (Join-Path $env:ANDROID_HOME 'platform-tools') + ';' + $env:Path
adb devices
npm.cmd run dev:android
```

For a physical test device, use `npm.cmd run start:mobile` and open the development URL in a compatible Expo Go client or a development build. A physical device must be able to reach the workstation and its development ports. The Android emulator can reach the workstation at `10.0.2.2`.

## Connect Auth, PostgreSQL, and the mentor

For a credential-free smoke test, leave the apps' environment files absent. The health endpoint and Android sample flow work with those defaults.

1. Copy [the environment template](../.env.example) to each app as `.env.local`. Set the `EXPO_PUBLIC_*` values in `apps/mobile/.env.local`. Set the `SUPABASE_*`, `DATABASE_URL`, and optional `MENTOR_*` values in `apps/web/.env.local`. Keep the database and mentor secrets in the web environment only. Use the same Supabase project URL and publishable key for both apps.
2. For a local Supabase stack, install and start Docker, then use the pinned CLI from the workspace root. For a hosted development project, apply the checked-in migration to that project using its SQL editor or the linked CLI. Keep the `prep` schema out of the Data API's exposed schemas.

   ```powershell
   npx.cmd --yes supabase@2.79.0 start
   npx.cmd --yes supabase@2.79.0 migration list --local
   npx.cmd --yes supabase@2.79.0 status
   ```

3. Set a password for the migration's restricted runtime role in the target database. Use a unique generated password and URL-encode it in the connection string. For a hosted project use the direct connection or session pooler with TLS certificate verification. For the default local stack use `postgresql://prep_runtime:<encoded-password>@127.0.0.1:54322/postgres`.

   ```sql
   alter role prep_runtime login password '<generated password>';
   ```

4. Enable email confirmation and set the Auth Site URL to the Next.js origin. Use local Auth at `http://127.0.0.1:54321` from Next.js and `http://10.0.2.2:54321` from the Android emulator. The Supabase status command shows the local mail viewer. Open the confirmation link, then return to Android and sign in. Use HTTPS for hosted origins and use the host's LAN address when testing on a physical device.
5. Provision a confirmed staff user in Supabase. Add their role through a trusted admin operation using their Auth user UUID.

   ```sql
   update auth.users
   set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role":"staff"}'::jsonb
   where id = '<staff-user-uuid>'::uuid;
   ```

   Sign in at `/staff`. Publish a question before creating a mock from it. Hosted learner catalogs display published staff content.
6. Set `MENTOR_API_KEY` and `MENTOR_MODEL` in the web environment for an HTTPS endpoint that accepts Chat Completions requests. Restart Next.js after changing environment values.

## Release criteria

- A signed Android internal test build can create and confirm a learner account, sign in again after app restart, and keep learner and staff access distinct.
- A learner can finish topic practice and a timed mock. Answers survive a force-stop, the displayed timer resumes against the same deadline, and retrying submission returns the same result.
- Published staff content appears in the learner catalog. Draft and reviewed content stay in the desk until publication. Learners cannot access another learner's attempt or see answer keys before completing an attempt.
- Mistake review and progress agree with the submitted answers. Live mentor responses work in Bangla and Banglish, with the editorial explanation available during an outage.
- The app remains readable with larger Android font settings, and staff can complete the editorial flow with a keyboard. GitHub Actions passes lint, type checks, tests, and the web build. `GET /api/health` returns HTTP 200 on the release backend.

## Foundation verification

- Windows checks passed for a clean npm install, workspace lint, all three workspace type checks, five domain tests, and the production Next.js build. The production npm audit reported zero vulnerabilities.
- The production web process returned HTTP 200 for `GET /api/health`, `/`, and `/staff` with empty integration settings.
- An isolated PostgreSQL fixture with simulated Auth verified the migration, private database grants, attempt ownership, scoring, deadlines, progress, mentor access checks, and staff publication of a question and a mock.
- Expo validated the SDK dependency versions and exported the Android bundle. Expo Go SDK 58 on a Pixel 3a XL API 32 emulator exercised practice, mistakes, progress, and a timed mock. After a force-stop, SQLite restored the selected answer and the countdown resumed against the original deadline.
- Live Supabase email and session flows, live AI responses in both languages, a signed Android build on a physical device, and the remote GitHub Actions run remain release checks.
