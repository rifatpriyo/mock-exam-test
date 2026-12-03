# Bangla Mock Prep release candidate

## GitHub Android beta 0.1.1

The GitHub beta uses the signed EAS staging APK, Android package `com.banglamockprep.app.staging`, and version code 3. Both the [hosted API](https://mock-exam-test.vercel.app/api/health) and Supabase point to staging. The beta signs new learners in immediately and pauses password recovery. The [GitHub release record](https://github.com/rifatpriyo/mock-exam-test/releases/tag/v0.1.1-beta.1) carries the exact source commit, EAS build, checksum, and device checks for that APK.

The downloadable beta has synthetic content and the approved mentor explanations. Physical-device and live-model validation remain pending. The production Android AAB and Google Play rollout are separate.

## Earlier internal candidate 0.1.0

- **Candidate** 0.1.0, Android version code 2
- **Verification date** December 2, 2026 (Asia/Dhaka)
- **Base commit** `7fad7a1a86399f74dc2e97506f90d984b0952c59`. The local demo APK includes workspace changes after that commit.
- **Latest migration** `20261201182255_mentor_metrics.sql`. Account deletion uses Supabase Auth hard deletion and the existing PostgreSQL cascades.
- **Target** Local evaluation first, with separate staging and production profiles. Public APK publication requires owner approval.

| Deliverable | Status |
| --- | --- |
| Local Android candidate | [Download the bundled debug APK](../.expo/release/bangla-mock-prep-demo.apk). Clean install passed on the Android 12 Pixel 3a XL API 32 emulator. |
| EAS internal staging APK | Finished and clean-installed from `2dddb95`. Hosted sign-in, timed-mock recovery after force-stop, and a 1/3 result passed. Signup and recovery email checks remain pending. [EAS build](https://expo.dev/accounts/rifatpriyo/projects/bangla-mock-prep/builds/66816e5e-2f16-405c-ba6d-5f394fe7a717) |
| Production AAB | Pending staged verification and production signing access. No hosted build link was generated. |
| Public publication | Awaiting owner approval. |

The local demo uses its own Android package, synthetic accounts, loopback service URLs and a disposable database.

## Hosted staging status

- Created `bangla-mock-prep-staging` under Priyo in Mumbai. Applied seven migrations to the empty PostgreSQL 17 staging database and verified that the recorded versions match the repository files, through `20261201182255`.
- Confirmed RLS on all 14 application tables, four seeded topics, and no `prep_private` schema access for `anon` or `authenticated`. The Vercel API uses the restricted runtime role and verified database TLS.
- The Mumbai staging checks used web commit `f73763bb58a91a9d363e94e52c3377d5d871d2df` with `APP_ENV=staging`. [Staging health](https://mock-exam-test.vercel.app/api/health) · [Vercel deployment](https://vercel.com/rifat-priyos-projects/mock-exam-test/HuAuSUPdKK6HdpoEg43A62G3EiBE)
- Provisioned two synthetic learners, an editor and a reviewer. Published a synthetic three-question math mock through the editorial database operations. The 40 launch questions and both 20-question mocks are in the review queue. Only the synthetic mock is learner-visible.
- Ran `node apps/web/test/verify-staging.mjs` against the Vercel origin. Hosted learner sign-in, catalog, published question payloads and public pages passed. A timed mock scored 1/3, duplicate submission returned the same result, and a second account received HTTP 404 for the attempt. [Hosted smoke evidence](../.expo/release/hosted-staging-check.json)
- On December 3, Maestro passed hosted learner sign-in, answer confirmation and the 1/3 result in Expo Go 58.0.6 on the x86_64 Android 12 emulator. This run used the development app and Metro. [Android development evidence](../.expo/release/hosted-android-development.xml)
- Confirmed a disposable learner was blocked before confirmation and could sign in after an admin-generated confirmation link redirected to the staged web page. The account deletion API removed that learner. Custom SMTP and the hosted recovery email template remain pending, so this check did not exercise email delivery.
- The mentor fixture regression passed locally. Hosted live-model validation remains pending because Vercel's provider secret has not been approved for the staging project's Production environment.
- The owned Expo project `@rifatpriyo/bangla-mock-prep` has a configured preview environment with the staging HTTPS endpoints and Supabase publishable key. The staging build uses the distinct Android package `com.banglamockprep.app.staging`, app version `0.1.0`, and build code `2`. The pinned EAS CLI submitted the build from a clean checkout of `2dddb9586108faa092bfba10f74dccc22c9481eb` after lint, types, 9 unit tests, 18 integration tests, 3 Playwright tests, the web build, and live staging preflight passed. [Release operations](RELEASE-OPERATIONS.md)

### Signed APK verification

On December 3, `apksigner verify --verbose --print-certs` confirmed the EAS APK's v2 signature and `aapt dump badging` reported Android API 24 minimum, API 36 target, and ARM64 and x86_64 support. The APK SHA256 is `e92185e312744bdbaaa6a734e69d009f255df62e8ee0f01ef1c70f608aa36ee6`. `adb install` succeeded on a clean Pixel 3a XL Android 12 emulator. Maestro signed in to staging using the installed app, started the published mock, saw server confirmation of a saved answer, force-stopped and reopened the app, resumed the same attempt, and submitted for 1/3. The flow passed in 68 seconds without Metro. Physical-device verification and real signup and recovery email delivery remain pending. [Maestro result](../.expo/release/hosted-android-apk.xml)

### Hosted load verification

The December 2 runs used commit `2d0173c`. The December 3 runs used `f73763b`, with Vercel functions and PostgreSQL 17 both running in Mumbai. The runner drives start, two answer saves, submit, and duplicate submit per learner. It excludes account provisioning and cleanup from latency measurements. All 100 accounts were removed after each run.

| Database connection | Requests | Errors | Overall p95 | Results |
| --- | ---: | ---: | ---: | --- |
| Session pooler | 157 | 128 (81.5%) | 6.17 s | 2 completed. The first runner compared serialized response key order, so its duplicate-result metric is inconclusive. |
| Transaction pooler, US functions | 500 | 0 | 22.58 s | 100 correctly graded, 100 repeat submissions matched, 0 duplicate results. |
| Transaction pooler, Mumbai functions | 500 | 0 | 2.12 s | 100 correctly graded, 100 repeat submissions matched, 0 duplicate results. |

Supabase logged 298 connection-limit errors in the first run. Attempt inserts took up to 6.83 ms, locked attempt reads up to 0.38 ms, and answer receipt inserts up to 1.26 ms. Index statistics show use of the attempt primary key, the one-open-attempt constraint and the receipt primary key. Switching to transaction pooling preserved per-transaction learner identity and TLS verification. Moving the functions to Mumbai reduced network overhead. The first Mumbai preparation was stopped by Supabase Auth throttling with 99 signed-in synthetic accounts. The runner now backs off longer on HTTP 429 during setup. The successful Mumbai run measured p95 of 2.38 s for start, 0.95 s for saving, 0.41 s for submit, and 0.38 s for repeat submit. This run measured 100 concurrent learners on staging.

Set `PREP_STAGING_API_URL`, `PREP_STAGING_SUPABASE_URL`, `PREP_STAGING_PUBLISHABLE_KEY`, `PREP_STAGE_SECRET`, `PREP_STAGING_RELEASE_COMMIT` and `PREP_STAGING_MOCK_TITLE` in a trusted shell. Use the staging server key and published `গণিত প্রস্তুতি মক` fixture. Run `node apps/web/test/load-staging.mjs`. It writes `.expo/release/load-hosted-staging.json`. Keep the staging server key out of the repository and client builds.

## Local demo APK evidence

- **APK SHA256** `18968122e3f2d63fa86111f4cc23815ba260125eefafe78f2bd41bd0953aad65`
- **APK build log** [Gradle single-worker build](../.expo/release/demo-build-serial.log)
- **Workspace source** [129-file hash manifest](../.expo/release/source-manifest.json)

The first dual-architecture build hit a Windows paging-file limit while compiling React Native Screens for ARM64. The same build succeeded with one Gradle worker. The APK contains ARM64 and x86_64 libraries and an embedded JavaScript bundle. Device execution was on x86_64. Physical Android and TalkBack checks remain pending.

## Local verification

| Check | Result |
| --- | --- |
| Workspace lint, TypeScript, domain tests, Next.js build and Expo export | Passed. Domain tests were 9/9. |
| Disposable PostgreSQL and API | 17/17 passed. Covered timed finalization and duplicate submits, revision pinning, permissions, account isolation, mentor regression and deletion. |
| Chromium | 3/3 passed. Covered staff workflow, responsive review, public account deletion, and cleanup of a failed confirmation URL. |
| Staging preflight | Refused to run without `PREP_STAGING_API_URL`. Staging and production Expo profiles resolved distinct package IDs using synthetic HTTPS configuration. |
| Local load | 100 learners, 500 requests, 1,003.86 ms overall p95, zero HTTP errors, 100 results and zero duplicate results. [Local measurements](../.expo/release/load-local.json) |
| Packaged Android timed mock | Passed without Metro. The installed app reopened on question 2 after an offline force-stop, retained both unsent edits, and replayed them on reconnection. The score was 2/3 with one unanswered question. [Recording](../.expo/release/timed-mock-demo.mp4) · [Restored attempt](../.expo/release/android/timed-mock-resumed.png) · [Result](../.expo/release/android/timed-mock-result.png) |
| Packaged Android learner flow | Passed on Pixel 3a XL API 32. Practice, mock restart, interrupted submission, score review, progress and second-account isolation passed. [Maestro JUnit](../.expo/release/learner-critical.xml) |
| Packaged Android recovery | Passed with a rejected incorrect code, a successful synthetic code reset, and restored sign-in after a restart. Real hosted email delivery remains a staging check. [Maestro JUnit](../.expo/release/learner-recovery.xml) |
| Packaged Android deletion | Passed with the second disposable learner. The app required the current password, completed deletion, and returned to the signed-out form. [Maestro JUnit](../.expo/release/demo-deletion.xml) · [Confirmation](../.expo/release/android/account-deleted.png) |

The local desktop used Windows, Node 22.22.0, Next.js 15.5.29, and PostgreSQL 17.12. The API tests used simulated Supabase Auth against a real disposable database. The mentor tests used controlled responses. The portfolio’s [example outputs](MENTOR-DEMO-CASES.json) come from the earlier evaluation and keep human review status visible.

```powershell
npm.cmd run lint
npm.cmd run typecheck
npm.cmd test
npm.cmd run build:web
npm.cmd run test:integration
npm.cmd run test:e2e
npm.cmd run bundle:android
$env:PREP_LOAD_REPORT = '.expo/release/load-local.json'
npm.cmd run test:load:local
```

With the [demo installed and forwarded](../README.md#run-the-demo), run the packaged mock check from a fresh fixture. It removes the API forward and closes any existing HTTP connection before making the offline edits.

```powershell
$env:PYTHONPATH = (Resolve-Path .expo/ui-automation).Path
& ([scriptblock]::Create((Get-Content apps/mobile/test/timed-mock-walkthrough.ps1 -Raw -Encoding UTF8))) -AppId com.banglamockprep.app.local -DemoReversePort 54332 -RestartWhileOffline -Scenario Manual -FixtureMinutes 5 -Recording .expo/release/timed-mock-demo.mp4 -EvidenceDirectory .expo/release/android
```

See the [release operations guide](RELEASE-OPERATIONS.md) for deployment checks and operator commands. The [portfolio demo](../README.md) reproduces the local fixture. The [full QA report](QA-RELEASE-CANDIDATE.md) and [mentor evaluation](MENTOR-EVALUATION.md) contain the previous candidate’s evidence and limits.

Maestro 2.13.0 can run the installed demo flows from the repository root. Run the critical flow first. Password recovery changes the synthetic learner’s password, and deletion removes the second synthetic learner. Restart the demo fixture for another clean run.

```powershell
foreach ($flow in @('learner-critical', 'learner-recovery')) {
  $source = Get-Content "apps/mobile/test/maestro/$flow.yaml" -Raw -Encoding UTF8
  $target = Join-Path $PWD ".expo/release/$flow-demo.yaml"
  [IO.File]::WriteAllText($target, $source.Replace('appId: com.banglamockprep.app', 'appId: com.banglamockprep.app.local'), [Text.UTF8Encoding]::new($false))
  maestro test --format junit --output ".expo/release/$flow.xml" $target
}
maestro test --format junit --output .expo/release/demo-deletion.xml apps/mobile/test/maestro/demo-deletion.yaml
```

## Local demo signup fix

The original demo Auth fixture supported sign-in for seeded accounts and returned an authentication error for new registration. It now creates a learner in the disposable database, lets the existing trigger create their profile, and issues a session immediately. The installed APK checksum is unchanged. The hosted confirmation flow is separate.

Lint and all 18 integration checks passed after the backend fix. The signup regression covers an immediate session, an empty profile and progress, duplicate email rejection, and sign-in with the original password. [Signup test](../apps/web/test/demo-signup.test.mjs)

Maestro created a disposable learner from the installed demo APK, opened Progress, and signed out. The test account was then deleted. [Android signup result](../.expo/release/demo-signup.xml)
