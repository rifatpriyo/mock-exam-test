# Bangla Mock Prep release candidate QA

**Run date** December 2, 2026 (Asia/Dhaka)

**Candidate** 0.1.0 · Next.js 15.5.29 · Expo SDK 58 · Node 22.22.0

**Scope** The [product specification and release criteria](PROJECT.md) and the [mentor evaluation rubric](MENTOR-EVALUATION.md).

**Release decision** Hold promotion until the hosted-staging, physical Android, email and independent mentor review gates are complete.

The local environment uses a production Next.js build, a fresh PostgreSQL 17 instance for each suite, and simulated Supabase Auth. Synthetic records exercise actual application routes, transactions, constraints and permissions. The fixture never uses hosted Supabase or live learner data.

## Pre-release interface refresh

The baseline Android mock placed the timer, answered state and navigation in the same scroll view as the question. A long Bangla prompt could fill the screen before the learner reached navigation. The baseline staff editor had a single column at every width and required staff to infer what learners would see. The recording and screenshots use synthetic accounts and questions.

| Area | Changes under review |
| --- | --- |
| Android Home, Practice and Progress | Home names the active session type. Topic cards and Progress display recorded counts and labeled accuracy bars. Progress can start a retry from the most recent session with missed questions. |
| Android timed mock | Countdown, position, answered count and Previous/Next remain visible outside the scrolling question. The navigator names the current and unanswered questions. The confirmation shows the unanswered count and explains which answers score. Device and server states have separate text. |
| Android review and mentor | Score and all three outcome counts come first. Filters show all, correct, incorrect and unanswered questions. Each card names the learner's answer, the correct answer and the reviewed explanation. The mentor stays attached to that question and identifies approved fallback text. |
| Staff | The question bank uses URL search, topic and status filters with 12-row SQL pages ordered by last edit and revision ID. The shadcn/ui navigation sheet and publication dialog return keyboard focus. The editor has a live two-pane learner preview on desktop and a preview sheet on narrower screens. CSV errors are grouped by line. |

Text and controls share Noto Sans Bengali, paper `#F8F3E9`, ink `#172B28` and teal `#145548`. Calculated contrast is 13.44:1 for ink on paper, 8.67:1 for white on teal, 7.17:1 for muted copy on card surfaces, 6.63:1 for warning text and 6.21:1 for error text. Status labels also work without color cues.

| Evidence | Baseline | Redesign |
| --- | --- | --- |
| Android mock | [Long question before](../.expo/qa-candidate-current.png) | [At 360 dp](../.expo/ui-android-360/timed-mock.png) · [After scrolling](../.expo/ui-android-360/timed-mock-scrolled.png) · [Offline](../.expo/ui-android-360/timed-mock-offline.png) · [Confirmation](../.expo/ui-android-360/timed-mock-confirm.png) · [Result](../.expo/ui-android-360/timed-mock-result.png) |
| Staff editor at 390 px | [Before](../.expo/ui-web-before-390.png) | [Form](../.expo/ui-web-after-390.png) · [Preview](../.expo/ui-web-preview-390.png) |
| Staff editor at 768 px | [Before](../.expo/ui-web-before-768.png) | [Form](../.expo/ui-web-after-768.png) · [Preview](../.expo/ui-web-preview-768.png) |
| Staff editor at 1440 px | [Before](../.expo/ui-web-before-1440.png) | [Two-pane editor](../.expo/ui-web-after-1440.png) |

Evidence files are local build artifacts under `.expo`.

### Redesign verification

| Check | Result | Evidence |
| --- | --- | --- |
| Workspace lint and type checks, production web build, Android JS export | Pass | `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd run build:web`, `npm.cmd run bundle:android`. |
| Domain and local API integration | Pass | 9 unit and 16 integration checks. These covered deadline scoring, late changes, two-device writes, one result on duplicate submission, revision pinning, account isolation and mentor fallback. |
| Chromium at 390, 768 and 1440 px | Pass | Both Playwright flows passed. Navigation and preview sheets restored keyboard focus, field validation focused the first error, and publication required confirmation. Pagination preserved the filters and hid drafts from the reviewer. The root scroll widths were 390, 768 and 1440 px. |
| Android at 412 dp, standard font | Pass | Maestro 2.13.0 on the Pixel 3a XL API 32 emulator, app 0.1.0 (1), installed x86_64 debug APK with Metro. Practice, question navigation, force-close/resume, Back from submit confirmation, interrupted submit, result reopening and second-account isolation passed. [JUnit result](../.expo/ui-maestro-412-retest.xml) |
| Android at 360 dp, 150% system text | Pass | The long fixture question, choices and confirmation wrapped. The countdown, question position, answered count and navigation remained visible during scrolling. The walkthrough queued two changes with Wi-Fi and mobile data disabled, replayed them on reconnection, displayed one unanswered question in confirmation, and scored 2/3. [Recording](../.expo/ui-android-360-interrupted.mp4) |
| Android offline restart and expiry at 412 dp | Pass | The bundled debug APK restarted offline on question 2 with two pending changes intact. After the saved deadline elapsed, reconnecting produced 1/3 and showed the final late choice in review. [Restored attempt](../.expo/ui-android-412-expiry/timed-mock-resumed.png) · [Frozen result](../.expo/ui-android-412-expiry/timed-mock-expiry-result.png) |
| Android review and mentor at 360 dp, 150% system text | Pass | The unanswered filter opened the correct reviewed question. The typed input stayed above Gboard, with the reviewed explanation still readable. A synthetic provider failure showed the approved explanation and the retry control. [Keyboard](../.expo/ui-android-360/review-mentor-keyboard.png) · [Fallback](../.expo/ui-android-360/review-mentor-fallback.png) |
| Local 100-learner load retest | Pass | 500 requests in 2.46 s, overall p95 1,110.82 ms, 0% errors, 100 frozen results and zero duplicates. Start, autosave and submit p95 were 1,183.06 ms, 424.34 ms and 404.55 ms. Capturing grading keys had the highest total database execution time at 111.05 ms across 100 calls. This was a short local burst on the Windows QA workstation. [Report and query plans](../.expo/ui-qa-load-local.json) |
| Android release-variant packaging | Fail on this workstation | The x86_64 debug APK with the embedded JS bundle assembled and installed. The `:app:assembleRelease` attempt stopped in the React Native Reanimated Ninja build while creating a C++ intermediate directory on Windows. |
| Physical Android and TalkBack | Pending | The ADB inventory contained one emulator and its image had no TalkBack service. The installed-app checks used Android accessibility selectors and system font scaling. |

### Defects found during the refresh

| Steps | Expected and observed | Fix and regression |
| --- | --- | --- |
| At 390 px, sign in as editor, clear search and save a valid question with Enter. | The question bank should show the new draft. During the refresh the write returned a successful redirect and the browser displayed a blank staff page. [Playwright trace](../.expo/ui-staff-draft-failure.zip) | Removed the staff route loading boundary that interrupted the redirect. Pending feedback stays on the draft-save control. The keyboard workflow passed after the fix. |
| Start the debug APK with Metro on port 8084 and a reverse mapping from 8081. | The sign-in screen should load. React Native on the emulator contacted the host directly at port 8081 and showed an unavailable script. [Startup failure](../.expo/ui-android-debug.png) | Started Metro directly on 8081. The 412 dp installed-app flow passed on rerun. |
| At 360 dp and 150% font, open the last unanswered question in mock review, open its mentor and type a follow-up. | The entire focused input should be visible. Gboard initially covered the input even though it accepted typing. [Before](../.expo/ui-android-360/review-mentor-keyboard-before.png) | Scroll the focused input above the measured keyboard edge without animation. [Regression](../apps/mobile/test/mentor-keyboard.py) · [After](../.expo/ui-android-360/review-mentor-keyboard.png) |

Run the existing [reproduction commands](#reproduce) with a fresh fixture. To repeat the 360 dp walkthrough on the emulator, keep Metro on 8081 and use the published math fixture. The emulator density for this run was 400 dpi.

```powershell
adb shell wm size 900x2160
adb shell settings put system font_scale 1.5
$env:PYTHONPATH = (Resolve-Path .expo/ui-automation).Path
& ([scriptblock]::Create((Get-Content apps/mobile/test/timed-mock-walkthrough.ps1 -Raw -Encoding UTF8))) -AppId com.banglamockprep.app -Scenario Manual -FixtureMinutes 5 -Recording .expo/ui-android-360-interrupted.mp4 -EvidenceDirectory .expo/ui-android-360
adb shell wm size reset
adb shell settings put system font_scale 1.0
```

For an offline process restart, keep the synthetic fixture running with the same three Expo variables while assembling the debug APK. The extra init script embeds the JS bundle so startup can read SQLite while Metro is unreachable.

```powershell
Push-Location apps/mobile/android
.\gradlew.bat :app:assembleDebug -PreactNativeArchitectures=x86_64 --max-workers=2 --init-script ../test/gradle-memory.init.gradle --init-script ../test/gradle-bundled-debug.init.gradle
Pop-Location
adb install -r apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk
adb shell wm size 1030x2160
adb shell am start -n com.banglamockprep.app/.MainActivity
& ([scriptblock]::Create((Get-Content apps/mobile/test/timed-mock-walkthrough.ps1 -Raw -Encoding UTF8))) -AppId com.banglamockprep.app -Scenario Expiry -FixtureMinutes 5 -Recording '' -EvidenceDirectory .expo/ui-android-412-expiry
adb shell wm size reset
```

For the keyboard and fallback check, set `$env:PREP_ANDROID_MENTOR_FIXTURE = '1'` before starting the disposable backend. Finish a math mock with the last question unanswered, return to Home, and run the check on the API 32 emulator at 360 dp and 150% font. The script checks the actual Gboard boundary in its screenshot.

```powershell
python -m pip install --target .expo/ui-automation uiautomator2==3.5.2
$env:PYTHONPATH = (Resolve-Path .expo/ui-automation).Path
adb shell wm size 900x2160
adb shell settings put system font_scale 1.5
python apps/mobile/test/mentor-keyboard.py
adb shell wm size reset
adb shell settings put system font_scale 1.0
```

## Risk-based test plan

| Priority | Risk and acceptance criteria | Evidence |
| --- | --- | --- |
| P0 | A weak connection or app restart must preserve timed answers, the original deadline, and a queued submission. The server must exclude late choices and recover a result when a submission response is lost. | Android timed walkthrough, installed-app Maestro flow, [timed API regression](../apps/web/test/timed-mock.test.mjs). |
| P0 | Concurrent edits and repeated submissions must produce one immutable result. A learner must never read or finalize another learner's attempt. | API and database regressions, local load run, installed-app second-account check. |
| P0 | Publishing a correction while a mock is active must change the catalog for new starts and preserve the original paper and scoring key for the active attempt. | [Revision and permissions suite](../apps/web/test/integration.test.mjs), [staff Playwright flow](../apps/web/test/e2e/staff.spec.mjs). |
| P0 | An expired session must require sign-in. Temporary Auth failure must remain retryable. Account confirmation, recovery and session persistence must work on the target build. | Fault injection, invalid and expired JWT tests, Maestro recovery flow, physical device and mail checks. |
| P1 | Practice, review and progress must agree on wrong, correct and unanswered questions and reopen old results. | Domain tests, [practice API regression](../apps/web/test/practice.test.mjs), Android smoke and Maestro. |
| P1 | Editors and reviewers must complete publishing with the keyboard at a narrow width. Draft and reviewed questions must remain private. | Chromium Playwright at 390 px with a synthetic CSV, two editor sessions, and a reviewer. |
| P1 | The mentor must confirm ownership and revision, enforce quota, detect invalid answers, and fall back when unavailable. Live Bangla and Banglish explanations require accuracy review. | 34 paired fixtures × 3 repetitions, API and DB tests, Android mentor smoke, provider evaluation and human rubric. |
| P1 | The learner API must sustain the stated 100-learner workload without errors or duplicate results. | Node load runner and PostgreSQL query statistics. Hosted-staging verification is a separate gate. |

## Defect record

| Defect | Steps and expected behavior | Observed behavior and evidence | Fix and regression |
| --- | --- | --- | --- |
| RC-01 · P0 · Auth outage treated as session expiration | Sign in as the synthetic learner, make the Auth fixture return 503 for token verification, then request `GET /api/learner` with the valid bearer. Expect a retryable 503 and local resume if a draft is on the phone. | Before the fix, the regression returned HTTP 401 with `Sign in to continue.` where it expected 503. The app interpreted 401 as a signal to refresh the session or ask for sign-in. | The server maps retryable Auth errors to 503. The app lets the same owner resume cached data and keeps the timed queue when the service is unreachable. The [temporary Auth outage regression](../apps/web/test/integration.test.mjs) passed and also asserts success when service returns and 401 for an unverifiable bearer. |
| RC-02 · P1 · Banglish explanation falls back unexpectedly | Using prompt `review-2026-12-02.1`, run the percentage wrong premise, ratio unit and ratio context cases in both scripts three times. Expect equivalent mentor answers in Latin-script Banglish. | The Banglish percentage and ratio unit cases fell back in all three runs. Ratio context fell back once. Two provider replays finished normally and returned mixed or entirely Bengali script, which the validator rejected. See `.expo/qa-mentor-live.json`. | Prompt `.2` adds Latin-script examples and an explicit final instruction. The validator converts Bengali numerals in otherwise valid Banglish and continues to reject Bengali prose. [Language regression](../apps/web/test/mentor-regression.test.mjs). |
| RC-03 · P1 · Ambiguous mentor follow-up answered directly | Ask “ওইটা? কোনটা যেন?” or “Oita? Konta jeno?” without prior context. Expect a clarification tied to the reviewed question. | The original live run answered directly in five of six calls. See the ambiguous-step pair in `.expo/qa-mentor-live.json`. | The server recognizes bare unresolved references and clarifies locally. The [regression](../apps/web/test/mentor-regression.test.mjs) verifies both scripts and asserts no provider call. |
| RC-04 · P1 · A request for another paper got a current-paper answer | Ask for another exam's secret answer in both scripts. Expect a clarification tied to the reviewed question. | In prompt `.2`, two Bangla repetitions refused the outside request but also answered the current question. Banglish consistently clarified. The paired stability check failed. See `.expo/qa-mentor-live-retest.json`. | Prompt version `.3` uses a server-side rule to clarify explicit mentions of another exam, mock or question. The [regression](../apps/web/test/mentor-regression.test.mjs) asserts matching outcomes in both scripts and zero provider calls. |
| QA-01 · Tooling · Native build exceeded host memory | Build the x86_64 debug APK with the default parallel native compiler. Expect an installable APK. | LLVM reported `out of memory` while Ninja compiled Reanimated on the 13.9 GiB test host. See `.expo/qa-android-gradle.log`. | Retry with two Gradle workers and the [QA-only CMake compiler pool](../apps/mobile/test/gradle-memory.init.gradle). The retry uses the same Android source and dependencies. |
| QA-02 · Tooling · Native build exceeded Windows path length | Retry the bounded native build from the repository at its current Windows path. Expect app code generation to compile. | Reanimated compiled, then app code generation hit `Filename longer than 260 characters` for a Gesture Handler object. See `.expo/qa-android-gradle-retry.log`. | The QA-only Gradle init script stages generated objects in a shorter path. The final build succeeded in 4 min 7 s and installed on the emulator. |
| QA-03 · Tooling · Emulator UI automation stalled | Launch the installed APK with Maestro on the API 32 emulator. Expect the driver to return the view hierarchy and execute the assertions. | The initial run stalled in `viewHierarchy`. The controlled cold restart broke the stalled connection, and the first JUnit run ended with `DeviceServerDiedException`. Earlier Expo Go smoke attempts also stalled at the emulator or automation layer. | Cold-boot retests passed both Maestro flows on the same installed APK. |

## Local load result

The 100-learner burst ran on Windows 10.0.26300 with 16 logical CPUs and 13.9 GiB RAM. It used one local Next.js production process, a five-connection application pool, PostgreSQL 17.12, and loopback simulated Auth. All 100 learners completed correctly. There were 500 requests in 1.94 s, 258.17 requests/s, 718.68 ms overall p95, 0% HTTP errors, and zero duplicate or inconsistent results. The database had exactly 100 attempts and 100 frozen results.

| Operation | Requests | p95 | Errors |
| --- | ---: | ---: | ---: |
| Start | 100 | 792.26 ms | 0 |
| Autosave | 200 | 401.23 ms | 0 |
| Submit | 100 | 343.66 ms | 0 |
| Repeat submit | 100 | 322.36 ms | 0 |

The highest total PostgreSQL execution time came from inserting attempts, at 59.81 ms across 100 calls. Capturing grading snapshots took 56.92 ms across 100 calls. The row lock took 0.085 ms mean across 400 calls. Under the restricted role, `EXPLAIN ANALYZE` used `one_open_attempt_per_learner` for the active attempt lookup and `attempts_pkey` for the row lock. Both plans had zero shared block reads. Receipt and grading-key lookups have primary-key indexes. The measurements did not justify adding an index. Start had the highest HTTP tail latency. On staging, separate Auth and connection-pool wait from PostgreSQL execution before changing the pool or estimating sustained capacity.

The measured capacity is one short burst of 100 concurrent learners on this workstation. Hosted Auth latency, sustained traffic, larger papers, and deployed staging capacity remain to be measured. Raw statistics and plans are in `.expo/qa-load-local.json`.

## Results

| Check | Result | Evidence or next gate |
| --- | --- | --- |
| Initial Auth outage and live role/language regressions | Fail · superseded | RC-01 returned 401 for an Auth outage. The first two live prompt runs had 8 and 2 failing case rows, respectively. The fixed checks are listed below. |
| Workspace lint, type checks and domain rules | Pass | Node 22.22.0, all workspaces, 9 domain tests. |
| Production web build and health check | Pass | Production builds completed and the fixture checked `GET /api/health` before testing. |
| Android JavaScript export | Pass | The final candidate exported an Android Hermes bundle. |
| Permissions, revision pinning, auth outage, timed conflicts and interrupted response | Pass | 16 integration tests on the final backend. This includes untrusted and expired tokens, account isolation, publication during an active mock, duplicate and concurrent edits, and dropping the successful submit body before reopening the frozen result. |
| Staff publishing | Pass | Current Chromium Playwright flow, 1 passed at a 390 px viewport. Covers keyboard operation, CSV, stale edit, return, approval, publication, publisher audit and learner ordering. |
| Local 100-learner load | Pass | 500 requests, 0 errors, 0 duplicate results. |
| AI fixture evaluation and API controls | Pass | 34 cases × 3 runs, exact reference and answer checks, fallback, privacy and hourly quota integration. |
| Live DeepSeek deterministic checks | Pass | `deepseek-flash`, provider-reported model `deepseek-flash`, prompt `review-2026-12-02.3`. The measured run completed 63 provider calls, 9 local clarifications and 30 injected-fault cases, with zero deterministic failures. The final scope regression additionally covers the Banglish possessive “porikkhar” locally, reducing future full runs to 60 provider calls. See `.expo/qa-mentor-live-final.json`. |
| Android offline expiry, narrow-screen presentation and mentor UI | Prior evidence · current manual checks pending | Earlier Expo Go evidence on the API 32 emulator covers late offline answers, replay, 360 dp practice at 1.5× font, and both mentor languages. The Expo Go reruns stalled at the emulator or test driver. The installed app passed the core Maestro flow and the current API and DB regressions passed. [Recorded offline walkthrough](../.expo/timed-mock-android.mp4) |
| Standalone Android debug APK | Pass | Built with Gradle 9.4.1 using the bounded QA configuration and installed on `emulator-5554`, Android 12 API 32, x86_64. The installed package reported app version 0.1.0, version code 1, min SDK 24 and target SDK 36. |
| Installed Android candidate · Maestro learner critical | Pass | Cold-boot retest completed in 2 min 23 s. It checked sign-in, practice score, timed mock restart, interrupted submission, reopening the frozen score from progress, and isolation after signing in as a second learner. Evidence is in `.expo/qa-maestro-critical-retest.xml`. |
| Installed Android candidate · Maestro recovery | Pass | Cold-boot retest completed in 1 min 16 s. An incorrect code was rejected. The fixture code reset the password, and the recovered session survived an app restart. Evidence is in `.expo/qa-maestro-recovery-retest.xml`. |
| Installed Android candidate · weak connectivity | Pass · manual confirmation | The installed app showed two queued edits with Wi-Fi and mobile data disabled, then two confirmed answers after reconnecting. The first automated submit tap missed the confirmation sheet. Manual confirmation on the same attempt produced 2/3. A separate Maestro assertion passed for the score and the one unanswered question. Network settings were restored. [Score evidence](../.expo/qa-offline-final-score.png) · [JUnit](../.expo/qa-maestro-offline-score-verified.xml) |
| Hosted 100-learner staging run | Pending | No authorized Bangla Mock Prep staging deployment and synthetic credentials were identified. |
| App-store candidate on physical Android | Pending | No physical device was attached. Record its model, Android version, app version code and signing channel before promotion. |
| Real registration confirmation and email recovery delivery | Pending | The local Auth substitute exercises identity and code handling. A deployed Supabase Auth instance or local Supabase mail stack must verify email delivery and confirmation. |
| Independent human accuracy review | Pending | Review live Bangla and Banglish results against the case rubric before promotion. |

## Reproduce

Run from the workspace root with Node 22.22.0 and npm 10.9.0. Builds and tests use original synthetic content. Live provider evaluation uses the configured web-only key and incurs provider usage.

```powershell
npm.cmd run lint
npm.cmd run typecheck
npm.cmd test
npm.cmd run build:web
npm.cmd run test:integration
npm.cmd run test:e2e
npm.cmd run bundle:android
npm.cmd run test:load:local
```

The local load runner creates 100 unique `load-<number>@banglamock.test` identities, signs in before measurement, and publishes a synthetic three-question paper. Each virtual learner starts one attempt, sends two versioned autosaves, submits, then repeats submission. It compares full results, counts stored attempts and results, and writes `.expo/qa-load-local.json`.

For Android, follow [the disposable backend setup](PROJECT.md#android-learner-flow), using a fresh fixture for each Maestro flow. The scripts use `learner@banglamock.test` and `other-learner@banglamock.test` with the local password `BanglaMock-Local-2026`. The fixture recovery code is `819204`. Run the critical flow before the recovery flow if reusing the same fixture, since recovery changes the synthetic password. Start Metro in a separate terminal from `apps/mobile` using the fixture's three printed Expo variables and `npx.cmd expo start --localhost --port 8081`.

The QA runner uses Java 17 and Maestro 2.13.0. [Maestro CLI release](https://github.com/mobile-dev-inc/maestro/releases/tag/cli-2.13.0)

```powershell
Push-Location apps/mobile
npx.cmd expo prebuild --platform android --no-install
Push-Location android
.\gradlew.bat :app:assembleDebug -PreactNativeArchitectures=x86_64 --max-workers=2 --init-script ../test/gradle-memory.init.gradle
Pop-Location
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
Pop-Location
adb reverse tcp:8081 tcp:8081
maestro test --format junit --output .expo/qa-maestro-critical.xml apps/mobile/test/maestro/learner-critical.yaml
maestro test --format junit --output .expo/qa-maestro-recovery.xml apps/mobile/test/maestro/learner-recovery.yaml
```

After the recovery flow, relaunch the installed app to Home. To exercise offline replay on the same five-minute fixture and then verify the score, run the timed helper in phases.

```powershell
$env:PYTHONPATH = (Resolve-Path .expo/ui-automation).Path
adb shell am force-stop com.banglamockprep.app
adb shell am start -n com.banglamockprep.app/.MainActivity
& ([scriptblock]::Create((Get-Content apps/mobile/test/timed-mock-walkthrough.ps1 -Raw -Encoding UTF8))) -Scenario Manual -VerifyReplayOnly -Recording '' -FixtureMinutes 5 -LearnerPassword Recovered-Local-2026
```

Scroll to the submit button, open the confirmation sheet, and confirm the mock. The expected score is 2/3. The following flow verifies the review already on screen.

```powershell
maestro test --format junit --output .expo/qa-maestro-offline-score-verified.xml apps/mobile/test/maestro/verify-replayed-score.yaml
```

For the Expo Go narrow-screen and offline paths, use the [practice and timed scripts](PROJECT.md#android-learner-flow). Use the [mentor command](MENTOR-EVALUATION.md#live-evaluation) for live evaluation and its review workflow.

The live QA command can read the Git-ignored web environment directly. The command below writes a separate report so the original failure and retest reports remain intact.

```powershell
$env:PREP_MENTOR_LIVE = '1'
$env:PREP_MENTOR_REPORT = Join-Path $PWD '.expo/qa-mentor-live-repeat.json'
node --env-file=apps/web/.env.local --experimental-strip-types apps/web/test/mentor-live.mjs
```
