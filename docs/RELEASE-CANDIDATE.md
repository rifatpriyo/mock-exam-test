# Bangla Mock Prep release candidate

- **Candidate** 0.1.0, Android version code 2
- **Verification date** December 2, 2026 (Asia/Dhaka)
- **Base commit** `7fad7a1a86399f74dc2e97506f90d984b0952c59`. The local demo APK includes workspace changes after that commit.
- **Latest migration** `20261201182255_mentor_metrics.sql`. Account deletion uses Supabase Auth hard deletion and the existing PostgreSQL cascades.
- **Target** Local evaluation first, with separate staging and production profiles. Public APK publication requires owner approval.

| Deliverable | Status |
| --- | --- |
| Local Android candidate | [Download the bundled debug APK](../.expo/release/bangla-mock-prep-demo.apk). Clean install passed on the Android 12 Pixel 3a XL API 32 emulator. |
| EAS internal staging APK | The Priyo staging database is ready. The HTTPS API deployment, signup email verification, Expo signing and clean APK install are pending. |
| Production AAB | Pending staged verification and production signing access. No hosted build link was generated. |
| Public publication | Awaiting owner approval. |

The local demo uses its own Android package, synthetic accounts, loopback service URLs and a disposable database.

## Hosted staging status

- Created `bangla-mock-prep-staging` under Priyo in Mumbai. Applied seven migrations to the empty PostgreSQL 17 staging database and verified that the recorded versions match the repository files, through `20261201182255`.
- Confirmed RLS on all 14 application tables, four seeded topics, and no `prep_private` schema access for `anon` or `authenticated`. The database still needs a provisioned runtime login, synthetic staging accounts and a published synthetic mock.
- Added a manual GitHub Actions workflow to verify the Expo staging settings, build the signed APK, and retain it with its checksum. The workflow needs the HTTPS API, a configured mail sender, and the owned Expo project before it can run. [Release operations](RELEASE-OPERATIONS.md)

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
