# Mentor evaluation

The case bank contains 17 paired requests in Bangla and Banglish, for a total of 34 cases. It uses four synthetic, worked question revisions and covers step-by-step help, wrong premises, context from an earlier follow-up, unrelated questions, ambiguity, and five provider failure paths. Each pair has an accuracy rubric and an expected result. [Case bank](../apps/web/test/mentor-cases.mjs)

CI runs each case three times through the production validator with a controlled provider response. The checks compare the response schema, outcome, official answer index, exact reference revision, and explanation source across all six runs in a pair. Word choice can vary. Failure cases must preserve the exact approved explanation and report the expected reason. The separate API integration test exercises authorization, the hourly counter under concurrent requests, and metadata recording.

For the Android smoke test, set `PREP_ANDROID_MENTOR_FIXTURE=1` before starting the [disposable Android backend](PROJECT.md#android-learner-flow). Start Expo Go with the fixture's printed variables, then run the script below from Home. It uses the same `uiautomator2` setup as the [timed mock walkthrough](PROJECT.md#timed-mocks).

```powershell
$env:PYTHONPATH = (Resolve-Path .expo/ui-automation).Path
python apps/mobile/test/mentor-smoke.py
```

The smoke test passed on a Pixel 3a XL API 32 emulator in Expo Go. It checked a Banglish follow-up in practice review, the approved fallback and retry control, and a Bangla response in a completed mock review. The backend used PostgreSQL with simulated Auth and a simulated DeepSeek provider.

## Live evaluation

Run from the workspace root with Node 22. This command makes 60 billable requests for the substantive cases. Four ambiguous or other-paper cases are clarified locally and ten failure cases use injected faults. The default report is `.expo/mentor-live-report.json`; set `PREP_MENTOR_REPORT` to use a different path.

```powershell
$mentorSecret = Read-Host 'DeepSeek API key' -AsSecureString
$env:DEEPSEEK_API_KEY = [System.Net.NetworkCredential]::new('', $mentorSecret).Password
$env:PREP_MENTOR_LIVE = '1'
try {
  npm.cmd run test:mentor:live
} finally {
  Remove-Item Env:DEEPSEEK_API_KEY, Env:PREP_MENTOR_LIVE -ErrorAction SilentlyContinue
  $mentorSecret.Dispose()
  Remove-Variable mentorSecret
}
```

The report includes the synthetic question and follow-up alongside each returned explanation and fallback. It records latency, the configured model, the model and fingerprint reported by the provider when present, the prompt version, and remaining issues. A deterministic failure exits with code 1 after writing the report. The provider may report the public model alias without a more specific version. Keep the report alongside the release signoff so its results can be tied to that particular run.

## Explanation review

For each live attempt, a Bangla/Banglish reviewer should read the exact source question and worked explanation and compare the generated explanation against the case rubric. Check the reasoning and every factual claim, including arithmetic and why distractors are wrong. Check that the wording is natural in the requested script and that a clarification keeps the conversation on the reviewed question. Mark each case pass or fail with reviewer initials, date, and any corrections. The live report leaves these checks pending for a reviewer because an answer index and a matching revision ID cannot establish the factual accuracy of free-form prose.
