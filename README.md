# Bangla Mock Prep

Bangla-first Android practice for Bangladesh’s job exams. Practice a topic, take a timed mock, recover an interrupted attempt, and review mistakes. Staff use a web dashboard to draft, review, and publish questions.

**[Download the Android APK](https://github.com/rifatpriyo/mock-exam-test/releases/download/v0.1.1-beta.1/bangla-mock-prep-v0.1.1-beta.1.apk)** · [Release notes and SHA-256 checksum](https://github.com/rifatpriyo/mock-exam-test/releases/tag/v0.1.1-beta.1) · [Web demo](https://mock-exam-test.vercel.app/)

## Install and try it

1. Download the APK on an Android 7.0+ device. Open it from Downloads and, if Android prompts, allow installs from the app you opened the file with.
2. Open **Bangla Mock Prep Staging** and tap **অ্যাকাউন্ট তৈরি করুন**. Use an email address you control and a unique password of at least eight characters. Signup signs you in immediately. Email verification and password reset are paused for this beta, so keep your password somewhere safe.
3. Try a topic in **অনুশীলন** or open **গণিত প্রস্তুতি মক** under **মক**. You can view the worked solution after submitting and check your results under **অগ্রগতি**.

The APK connects to the hosted beta and needs internet for signup, sign-in, and opening a new mock. Once a mock is open, choices can be saved locally during an interruption. Only answers received by the server by the deadline count toward the score. The beta has a synthetic practice bank and a three-question math mock. The two 20-question launch papers are in editorial review.

[Support](https://mock-exam-test.vercel.app/support) · [Privacy](https://mock-exam-test.vercel.app/privacy) · [Delete a learner account](https://mock-exam-test.vercel.app/delete-account)

## Learner and staff screens

| Timed mock | Answer review |
| --- | --- |
| <img src="docs/screenshots/learner-mock.jpg" width="240" alt="Timed mock with a choice saved on the phone while offline"> | <img src="docs/screenshots/learner-review.jpg" width="240" alt="Reviewed question with its approved Bangla worked solution"> |

<img src="docs/screenshots/staff-editor.jpg" width="760" alt="Staff question editor beside the learner preview of a Bangla question">

The staff desk uses editor and reviewer roles. A published mock pins specific question revisions, so later corrections preserve grades on existing attempts. The learner mentor is scoped to the question being reviewed. The hosted beta shows approved explanations. The repo includes a server-side DeepSeek adapter and repeatable Bangla and Banglish evaluation fixtures.

## Run locally on Windows

Use Node.js 22 and npm 10. The self-contained demo uses disposable PostgreSQL, simulated Auth, and deterministic mentor responses.

```powershell
npm.cmd ci
npm.cmd run build:web
node apps/web/test/android-fixture.mjs --demo
```

Keep the server running. Open the [local staff desk](http://127.0.0.1:54332/staff) as `reviewer@banglamock.test` or `editor@banglamock.test`. The local-only learner is `learner@banglamock.test`. All three use the fixture password `BanglaMock-Local-2026`. Restarting the demo server clears demo accounts and progress.

For the local Android demo, run these commands in a second terminal with the Android SDK and JDK 17 installed.

```powershell
.\apps\mobile\test\build-demo-apk.ps1
adb reverse tcp:54331 tcp:54331
adb reverse tcp:54332 tcp:54332
adb install -r .expo/release/bangla-mock-prep-demo.apk
adb shell am start -n com.banglamockprep.app.local/.MainActivity
```

| Workspace | Role |
| --- | --- |
| [`apps/mobile`](apps/mobile) | Expo Router, secure session storage, and SQLite attempt recovery |
| [`apps/web`](apps/web) | Next.js API, staff editorial desk, and server-side mentor adapter |
| [`packages/domain`](packages/domain) | Shared types, scoring rules, and pure domain logic |
| [`supabase/migrations`](supabase/migrations) | PostgreSQL migrations, authorization, and grading |

## 60-second demo

| Time | Show |
| --- | --- |
| 0–12 s | Open the math mock in the Android demo. Choose an answer and point to the timer and server confirmation. |
| 12–30 s | Run `adb reverse --remove tcp:54332` and reopen the app to close its existing connection. Change an answer and show the device-only status. Force-stop and reopen, then resume the same question. |
| 30–43 s | Restore the API forward with `adb reverse tcp:54332 tcp:54332`. Wait for confirmation and submit. Show the score, unanswered count, and worked solution. |
| 43–60 s | In the local staff desk, open the same published revision as the reviewer. Compare its approved explanation with the learner’s and open the AI evaluation report to show the tested Bangla and Banglish cases. |

[Project specification](docs/PROJECT.md) · [QA and regression](docs/QA-RELEASE-CANDIDATE.md) · [AI evaluation](docs/MENTOR-EVALUATION.md) · [Reviewer demo cases](docs/MENTOR-DEMO-CASES.json) · [Release record](docs/RELEASE-CANDIDATE.md) · [Release operations](docs/RELEASE-OPERATIONS.md)
