# Bangla Mock Prep

Bangla-first Android exam practice for Bangladeshi job candidates. Learners pick a topic, take timed mocks, recover unsent answers, and review their progress. An editorial dashboard lets staff draft, review, and publish pinned question revisions. The mentor explains only the currently reviewed question.

<img src="docs/screenshots/learner-mock.jpg" width="200" alt="Bangla timed mock with an offline answer queued"> <img src="docs/screenshots/learner-review.jpg" width="200" alt="Approved mentor explanation after a provider failure"> <img src="docs/screenshots/staff-editor.jpg" width="525" alt="Staff question editor beside its live learner preview">

## Run the demo

Use Node 22 and npm 10. The local demo uses a disposable database, simulated Supabase Auth, and deterministic mentor responses. It requires no cloud account.

```powershell
npm.cmd ci
npm.cmd run build:web
node apps/web/test/android-fixture.mjs --demo
```

Keep the demo server running. On Android, tap **অ্যাকাউন্ট তৈরি করুন** and use a test email such as `my-demo@banglamock.test` and a throwaway password of at least eight characters. The demo signs you in immediately and sends no confirmation email. You can also use `learner@banglamock.test` on Android or sign in as `reviewer@banglamock.test` or `editor@banglamock.test` in the [local staff desk](http://127.0.0.1:54332/staff). The seeded password is `BanglaMock-Local-2026`. Restarting the server clears demo accounts and progress.

On Windows with the Android SDK and JDK 17, build the APK from a second terminal. The demo app installs alongside other variants. Apply the USB or emulator port forwards each time the device reconnects.

```powershell
.\apps\mobile\test\build-demo-apk.ps1
adb reverse tcp:54331 tcp:54331
adb reverse tcp:54332 tcp:54332
adb install -r .expo/release/bangla-mock-prep-demo.apk
adb shell am start -n com.banglamockprep.app.local/.MainActivity
```

The release record identifies the APK actually built and tested in this workspace. [Candidate status and artifact](docs/RELEASE-CANDIDATE.md)

## 60-second demo

| Time | Show |
| --- | --- |
| 0–12 s | Sign in as the synthetic learner. Open the published math mock and select an answer. Point to the timer and server confirmation. |
| 12–30 s | Remove the API forward with `adb reverse --remove tcp:54332` and reopen the app to close its existing connection. Change an answer and show the device-only status. Force-stop and reopen again. Resume on the same question. |
| 30–43 s | Restore the API forward, wait for server confirmation, then submit. Show the score, unanswered count, and approved explanation in review. |
| 43–60 s | Switch to the reviewer’s staff session and open the published question revision. Compare its approved explanation with the same revision’s explanation in the learner’s mentor panel. Open the evaluation report to show the tested Bangla and Banglish pairs and approved fallback checks. |

**Stack** Expo Router, Expo SQLite, Next.js, Supabase Auth and PostgreSQL, TypeScript, and DeepSeek.

[Project specification](docs/PROJECT.md) · [Regression and accessibility reports](docs/QA-RELEASE-CANDIDATE.md) · [AI evaluation](docs/MENTOR-EVALUATION.md) · [Tested mentor output for reviewer demo](docs/MENTOR-DEMO-CASES.json) · [Release operations](docs/RELEASE-OPERATIONS.md)
