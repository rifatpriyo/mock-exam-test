# Bangla Mock Prep

The release setup assigns separate Android package identities to the local demo, staging, and production builds. The installed demo uses a disposable database and simulated Auth and mentor services. See the [release record](RELEASE-CANDIDATE.md) and [operations guide](RELEASE-OPERATIONS.md).

The pre-release interface refresh uses the existing Noto Sans Bengali fonts and shared paper, ink and teal colors. Android keeps timed navigation and the countdown outside the question scroll area. The staff dashboard uses selected shadcn/ui New York components with Tailwind utilities alongside the existing CSS. The question bank filters and pages rows through the existing staff-scoped PostgreSQL functions. See the [interface verification and screenshots](QA-RELEASE-CANDIDATE.md#pre-release-interface-refresh).

Bangla Mock Prep helps Bangladeshi job-exam candidates practice in Bangla, take timed mock exams, and learn from their results. The first release targets Android. Staff use a web content desk to write, check, and publish question banks and mocks.

## First-release scope

| User | Flow |
| --- | --- |
| Learner | Create an email and password account, confirm the email, sign in on Android, edit the display name, and reset the password with an emailed code. |
| Learner | Pick Bangla, mathematics, English, or analytical reasoning. Practice with up to ten published questions and submit at your own pace. |
| Learner | Pick a published mock, answer before its deadline, and submit. Reopen a running attempt after closing or backgrounding the app. |
| Learner | Review wrong and unanswered questions with the correct choice and editorial explanation. Request an AI explanation in Bangla or Banglish. |
| Learner | See completed attempts, overall accuracy, and topic-level results. Reopen earlier reviews from progress. |
| Staff | Sign in with a provisioned staff account. Editors draft and submit questions and mocks. Reviewers return, approve, and publish them. |

Future work includes iOS, payments, competitive rankings, and full offline catalogs or scored submissions. Sample practice uses original questions, runs locally without an account, and stores results on the device. Starting a timed mock requires the live learner API.

## Stack and decisions

| Decision | Implementation |
| --- | --- |
| One backend and one database | The Next.js App Router serves the content desk and learner API. Supabase Auth handles identities and Supabase PostgreSQL holds all shared application data. |
| Android UI | Expo SDK 58, Expo Router, React Native, and TypeScript in `apps/mobile`. Expo SecureStore holds the Android auth session. Expo SQLite holds account-scoped attempt recovery data. |
| Web UI and API | Next.js 15 and TypeScript in `apps/web`. `GET /api/health` checks that the app and shared topic contract load without credentials. |
| Shared rules | `packages/domain` defines topics, answer and attempt contracts, scoring, review, progress, and editorial transitions. Both apps consume the same workspace package. |
| Dependency policy | Workspace manifests pin direct dependencies, and the root lockfile drives clean installs. The root overrides pin patched PostCSS and Expo fingerprint dependencies. |
| Data access | Next.js verifies the Supabase Auth user and sets the user ID for the current database transaction. RLS limits profiles and attempts to their owner. PostgreSQL enforces editor and reviewer privileges at every editorial operation. The browser uses HTTP-only auth cookies and Android uses Expo SecureStore. |
| Content lifecycle | Draft → in review → reviewed → published. A reviewer can return content to draft. A correction starts a new draft version. A published mock contains ordered references to exact question revisions, and new attempts retain their original selected versions. |
| Staff dashboard | Editors share draft access. Every save or transition uses a revision edit token to detect intervening changes. Reviewers provide a return note, approve the revision, and publish it. Publisher identity and time are recorded in PostgreSQL. |
| Grading | The learner API projects published question ID, topic, text, and options. Answer keys and attempt grading snapshots live in `prep_private`. The runtime can read the caller's grading snapshot after submission. Legacy attempts keep their original IDs, questions, grades, and explanations. |
| Password recovery | Supabase sends a one-time code by email. Android and the staff site verify it in a temporary auth session, change the password, and return the user to sign-in. |
| Timing and recovery | The server sets a mock deadline and scores answers it received before that deadline. The app saves each selection in SQLite before showing it as selected and retries pending answers. Late submissions can retrieve the score for answers already received. Each learner can have one open attempt. |
| Mentor | The Next.js API sends the learner's exact reviewed question revision, selected choice, answer key, editorial explanation, and optional follow-up to the configured DeepSeek model. The mentor is available for every reviewed question, with ten provider requests per account per hour. |
| Visual direction | Warm paper, dark ink, evergreen for primary actions, and bundled Noto Sans Bengali. Use clear headings, spaced choices, visible keyboard focus, and Bangla next-action copy. |

## Windows PowerShell development

Use Node.js 22.22.0 and npm 10.9.0. Run these checks from the repository root.

```powershell
npm.cmd ci
npm.cmd run lint
npm.cmd run typecheck
npm.cmd test
npm.cmd run build:web
npm.cmd run test:integration
npm.cmd exec -w @bangla-mock-prep/web -- playwright install chromium
npm.cmd run test:e2e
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

## Local Auth and PostgreSQL

For a credential-free smoke test, leave the apps' environment files absent. The health endpoint and Android sample flow work with those defaults.

Start Docker Desktop, then run the pinned CLI from the workspace root. These commands start the local stack and provision synthetic accounts. The seeder accepts loopback connections only.

```powershell
npx.cmd --yes supabase@2.79.0 start
npx.cmd --yes supabase@2.79.0 migration list --local
$localSupabase = npx.cmd --yes supabase@2.79.0 status -o json | Out-String | ConvertFrom-Json
$env:PREP_LOCAL_AUTH_URL = $localSupabase.API_URL
$env:PREP_LOCAL_PUBLISHABLE_KEY = $localSupabase.ANON_KEY
$env:PREP_LOCAL_ADMIN_KEY = $localSupabase.SERVICE_ROLE_KEY
$env:PREP_LOCAL_ADMIN_DB_URL = $localSupabase.DB_URL
$env:PREP_LOCAL_JWT_SECRET = $localSupabase.JWT_SECRET
npm.cmd run db:seed
```

| Synthetic account | Access |
| --- | --- |
| `learner@banglamock.test` | Learner |
| `other-learner@banglamock.test` | Second learner for isolation checks |
| `editor@banglamock.test` | Editor |
| `reviewer@banglamock.test` | Reviewer |

All four use the local-only password `BanglaMock-Local-2026`. Rerunning the seeder restores those passwords and role assignments. Close the provisioning shell after use.

Copy [the environment template](../.env.example) to `apps/web/.env.local` and `apps/mobile/.env.local`. Fill only the values each app uses.

- Web uses `SUPABASE_URL=http://127.0.0.1:54321`, the local publishable key, and `DATABASE_URL=postgresql://prep_runtime:bangla-mock-local-runtime-only@127.0.0.1:54322/postgres`.
- Android emulator uses `EXPO_PUBLIC_SUPABASE_URL=http://10.0.2.2:54321`, the same publishable key, and `EXPO_PUBLIC_API_URL=http://10.0.2.2:3000`. For a physical test device, use the workstation's reachable address.

For a new Android registration, open the confirmation email in the local mail viewer printed by `supabase status`, follow the link, and return to Android to sign in. For password recovery, select the password reset action on Android or visit `/staff/recovery`, request a code, and enter it with the new password. The local recovery template displays the one-time code.

### Reset the local database and rerun integration tests

`db reset --local` replaces local data and reapplies the checked-in migrations. Back up local drafts first if they matter.

```powershell
npx.cmd --yes supabase@2.79.0 db reset --local
npm.cmd run db:seed
npm.cmd run build:web
$env:PREP_INTEGRATION_SUPABASE = '1'
npm.cmd run test:integration
Remove-Item Env:PREP_INTEGRATION_SUPABASE
```

The default `npm.cmd run test:integration` creates a disposable native PostgreSQL 17 cluster, applies the migrations in order, and runs the production Next.js app against the restricted database role and a simulated Auth service. The Supabase mode uses the live local Auth service and the database created by `db reset --local`. The real-mail check uses the local mail viewer. If a hosted migration fails, use its transaction error and the last successful migration to diagnose the problem. Verify changes on a fresh local database before retrying the hosted migration.

### Hosted configuration and role recovery

Apply the versioned migrations to a development project before promoting them. Back up the target database and deploy the matching Next.js build immediately after the migration because it replaces the original catalog tables. Keep `prep` and `prep_private` outside the Data API's exposed schemas. Use a generated runtime password, a direct connection or session pooler with verified TLS, and HTTPS origins. Keep `DATABASE_URL`, administrative credentials, and optional `DEEPSEEK_API_KEY` and `MENTOR_MODEL` in server-side environments. Enable Auth email confirmation and put the contents of the recovery template into the hosted Reset Password email template. [Recovery template](../supabase/templates/recovery.html)

Assign or revoke staff roles using a database administrator connection and the staff account's Supabase Auth UUID. The upgrade migrates former staff accounts to editors, so assign a reviewer separately before publishing.

```sql
alter role prep_runtime login password '<generated password>';
select prep.set_staff_role('<auth-user-uuid>'::uuid, 'editor');
select prep.set_staff_role('<another-auth-user-uuid>'::uuid, 'reviewer');
-- Revoke a role when the staff member leaves.
select prep.set_staff_role('<former-staff-auth-user-uuid>'::uuid, null);
```

Sign in at `/staff` with the editor and reviewer accounts. To correct published content, start a revision from the latest published version, edit the draft, and submit it through review. The catalog switches to the latest published mock revision. Earlier revisions and attempts retain their original question versions.

## Editorial dashboard and launch content

Use the staff search field to find topics, questions, or mocks. In a mock draft, add exact question revisions, set the duration, move questions with the order buttons, and open the learner preview. Editors can assemble a mock while its questions are under review. Every member must be out of draft before the mock enters review. Every member must be published before the reviewer approves or publishes the mock.

Import UTF-8 CSV from the questions section. The preview flags invalid physical lines and blocks the whole batch until it validates. Each successful import creates the batch as drafts in one transaction. The columns are `topic,prompt,option_a,option_b,option_c,option_d,correct,difficulty,explanation`. Use `A`–`D` and `easy`, `medium`, or `hard`. Topic codes are `bangla`, `math`, `english`, and `reasoning`.

After the local database setup and `db:seed`, stage the launch set in the same shell as the provisioning variables.

```powershell
npm.cmd run db:stage-launch
```

Staging submits 40 questions and both 20-question mocks for review. Keep them there until reviewers have checked the content and grading. The separate Playwright CSV uses synthetic fixtures and runs against a disposable database. [Launch content and topic mix](../content/launch/README.md)

The Chromium workflow passed at 390 pixels. It used separate editor and reviewer sessions to exercise keyboard submission, stale-save feedback across two editors, CSV preview and import, return notes, mock ordering, approval, and publication. The learner API returned the published mock in the saved order. A separate clean PostgreSQL test staged the launch bank and confirmed that neither launch mock was published.

## Release criteria

The [release candidate QA report](QA-RELEASE-CANDIDATE.md) records the current checks, defects, capacity measurement and promotion gates.

- A signed Android internal test build can create and confirm a learner account, sign in again after app restart, and keep learner and staff access distinct.
- A learner can finish topic practice and a timed mock. Answers survive a force-stop, the displayed timer resumes against the same deadline, and retrying submission returns the same result.
- Published staff content appears in the learner catalog. Draft and reviewed content stay in the desk until publication. Learners cannot access another learner's attempt or see answer keys before completing an attempt.
- Mistake review and progress agree with the submitted answers. Live mentor responses work in Bangla and Banglish, with the editorial explanation available during an outage.
- The app remains readable with larger Android font settings, and staff can complete the editorial flow with a keyboard. GitHub Actions passes lint, type checks, tests, and the web build. `GET /api/health` returns HTTP 200 on the release backend.

## Android learner flow

Home offers the active attempt first, then a published topic with previous wrong answers, or the topic picker. Progress uses completed attempts and divides correct answers by recorded answers. Skipped questions count toward the total on the individual result and can be retried along with wrong answers. After submission, the review shows the worked explanation for each question. A retry gets a new attempt ID and uses the original question and grading snapshot.

For a clean Android practice run without Docker, use the disposable PostgreSQL and simulated Auth fixture. This starts the production Next.js API and publishes a synthetic three-question practice topic and mock through the staff workflow. Keep the fixture process running during the smoke test.

```powershell
npm.cmd run build:web
node apps/web/test/android-fixture.mjs
```

In a second PowerShell window, paste the three `EXPO_PUBLIC_*` assignments printed by the fixture, set `ANDROID_HOME` if needed, and open Expo Go on a running Android emulator.

```powershell
$env:ANDROID_HOME = "$env:LOCALAPPDATA/Android/Sdk"
npm.cmd run dev:android
```

Once the app opens at Home, run the native smoke test in a third PowerShell window. Start with a fresh fixture for each run. The test uses the synthetic learner account and restores the emulator's display settings on exit.

```powershell
$env:ANDROID_HOME = "$env:LOCALAPPDATA/Android/Sdk"
& ([scriptblock]::Create((Get-Content apps/mobile/test/practice-smoke.ps1 -Raw -Encoding UTF8)))
```

`npm.cmd test` covers scoring and progress. `npm.cmd run test:integration` covers the signed-in practice API, reopening a stored result with a fresh session, learner isolation, and grading a retry. A full Supabase Auth and email run, live mentor responses, and signed physical-device verification remain release checks.

The Windows smoke test passed in Expo Go SDK 58 on the Pixel 3a XL API 32 emulator against the local Next.js API and PostgreSQL 17 with simulated Auth. It checked the published mock's question count and duration, then used a 360 dp viewport and 1.5× system font to read the long Bangla question and select answers. Android Back and Home resume preserved the question position and answers. The test submitted one correct answer, one wrong answer, and one omission, verified all three review states, force-stopped and reopened the app, and found the saved 1/3 result and 50% topic accuracy. Retrying opened a new session with the two missed questions.

## Timed mocks

A published mock starts online. The server returns the attempt ID, locked mock revision, paper, clock sample, and deadline. Before starting, Android explains that only answers accepted by the server before the deadline count. The answer snapshots used for grading stay tied to that attempt even if editorial staff later publish a correction.

Android writes the paper, current position, queued edits, and optional submit request to SQLite. A selected answer appears as saved after that write finishes. On reconnect, Android sends the original operation IDs in insertion order and refreshes its estimate of server time. Each change names the version it edited. A stale device gets the current server answer and can choose again. Review keeps the most recent unscored device choice for each question and explains why it was excluded.

Answer acceptance and finalization acquire the same PostgreSQL attempt row lock. PostgreSQL samples the clock under that lock. The first finalizer writes the completion timestamp and frozen result in one transaction. Manual submission, reads after expiration, and late replay use that operation. Repeated and concurrent submissions return the same result. An expired attempt is finalized when the server next processes it or lists the learner's progress.

To reproduce the two-minute emulator walkthrough, follow the Android learner fixture setup above and start the fixture with this override.

```powershell
$env:PREP_ANDROID_MOCK_MINUTES = '2'
node apps/web/test/android-fixture.mjs
```

Start Expo Go with the fixture's printed environment variables. Then run the walkthrough from the workspace root. Pass `-MetroPort` if Expo reports a port other than 8081.

```powershell
$env:ANDROID_HOME = "$env:LOCALAPPDATA/Android/Sdk"
python -m pip install --target .expo/ui-automation uiautomator2==3.5.2
$env:PYTHONPATH = (Resolve-Path .expo/ui-automation).Path
& ([scriptblock]::Create((Get-Content apps/mobile/test/timed-mock-walkthrough.ps1 -Raw -Encoding UTF8)))
```

The walkthrough uses synthetic content and writes an MP4 to `.expo/timed-mock-android.mp4`. The portable integration test exercises two independently signed-in clients against a disposable PostgreSQL database, operation ID replay, stale edits, cutoff enforcement, concurrent submission, and the frozen result.

The recorded Expo Go SDK 58 walkthrough passed on a Pixel 3a XL API 32 emulator against local Next.js and PostgreSQL 17 with simulated Auth. The learner confirmed one answer online, changed the next answer twice while Wi-Fi and mobile data were disabled, and force-stopped the app. On reopening offline, the same question and both queued changes were visible. The attempt reached its original deadline. After reconnecting, review scored the confirmed answer for a result of 1/3 and showed the last device choice with a late-arrival explanation. The emulator's network settings were restored.

The emulator also passed the manual submission scenario. Reconnecting before expiry replayed both offline edits, the confirmation reported one unanswered question, and the result was 2/3. To repeat this scenario from Home, append `-Scenario Manual -Recording ''` to the walkthrough command.

## Question mentor

The mentor is available on reviewed practice and mock questions, including correct answers. The learner can ask in Bangla or Banglish and send a short follow-up about the current question. The backend verifies access to the completed attempt and its exact grading revision. It sends that snapshot, the approved explanation, and up to one earlier follow-up to DeepSeek.

Set `DEEPSEEK_API_KEY` in the web server environment to enable the provider. `MENTOR_MODEL` defaults to `deepseek-flash`. The Flash model is DeepSeek's lowest-priced chat model. Requests disable thinking, have a 12-second timeout, and are limited to ten provider calls per learner per hour. When the provider is unavailable or validation fails, the UI shows the approved explanation with a retry when appropriate. [DeepSeek models and pricing](https://api-docs.deepseek.com/quick_start/pricing/)

The mentor records the configured model, provider-reported model and fingerprint when available, prompt version, latency, outcome, and fallback reason. These events omit user IDs, learner messages, and provider text. The separate usage counter is keyed by learner and hour. The evaluation guide covers the fixture suite, live report and explanation review. [Mentor evaluation](MENTOR-EVALUATION.md)

## Foundation verification

- Windows checks passed for a clean npm install, workspace lint, all three workspace type checks, five domain tests, and the production Next.js build. The production npm audit reported zero vulnerabilities.
- The production web process returned HTTP 200 for `GET /api/health`, `/`, and `/staff` with empty integration settings.
- An isolated PostgreSQL fixture with simulated Auth verified the migration, private database grants, attempt ownership, scoring, deadlines, progress, mentor access checks, and staff publication of a question and a mock.
- Expo validated the SDK dependency versions and exported the Android bundle. Expo Go SDK 58 on a Pixel 3a XL API 32 emulator exercised practice, mistakes, progress, and a timed mock. After a force-stop, SQLite restored the selected answer and the countdown resumed against the original deadline.
- Live Supabase email and session flows, live AI responses in both languages, a signed Android build on a physical device, and the remote GitHub Actions run remain release checks.

## Authentication and revision verification

- A clean native PostgreSQL 17 cluster applied all three migration versions. The integration suite exercised new and backfilled profiles, expired bearer tokens, staff cookie restoration, learner isolation, direct database permissions, draft visibility, and the public question shape.
- A question correction and a mock correction were published during the integration test. The earlier mock retained its exact question revision and earlier attempts kept their original grades. The upgrade also preserved a pre-migration grading snapshot.
- The simulated Auth service verified one-time-code password recovery and sign-out. Repeat registration confirmation and recovery with the local Supabase mail viewer when Docker is available.
- On the Android emulator, the synthetic learner reset their password, signed in, force-stopped and reopened the app, read the profile with the restored SecureStore session, and signed out.
