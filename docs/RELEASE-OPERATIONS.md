# Release environments and operations

| Environment | Android identity | Web and data |
| --- | --- | --- |
| Local demo | `com.banglamockprep.app.local`, bundled debug APK | Loopback Next.js and disposable PostgreSQL 17. Auth and DeepSeek are simulated. No hosted credentials are needed. |
| Staging | `com.banglamockprep.app.staging`, EAS `staging` internal APK | Owned staging web deployment and a separate Supabase project. Use synthetic accounts and a test mailbox. |
| Production | `com.banglamockprep.app`, EAS `production` AAB | Production HTTPS web deployment and its own Supabase project, signing credentials, provider settings and support mailbox. |

Set `APP_ENV` on the web service and each build profile. For each hosted environment set server-only `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `DATABASE_URL`, and `SITE_URL`. Set `SUPPORT_EMAIL` before production and when the staging contact is available. Use the restricted `prep_runtime` database login and separate provisioner credentials. Set the Android `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_SITE_URL`, `EXPO_PUBLIC_SUPABASE_URL`, and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` to that same environment. Set `EAS_PROJECT_OWNER` and `EAS_PROJECT_ID` with values from the owned Expo project. Provide them to the local EAS CLI and to the profile environment. Keep database URLs, Supabase secret keys, DeepSeek credentials and signing materials out of mobile variables, tracked files, and build logs.

## Vercel web project

Set the Root Directory to `apps/web`, use the Next.js framework preset, and enable **Include source files outside of the Root Directory in the Build Step** for `packages/domain` and the root npm lockfile. The web manifest selects Node.js 22. The checked-in `apps/web/vercel.json` install command uses `npm ci` with build-time dependencies, including the workspace's pinned TypeScript. Let Vercel use `npm run build` in `apps/web`. [Vercel monorepo settings](https://vercel.com/docs/monorepos) · [Node.js versions](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions)

Use the confirmed public staging origin for the Android API and Auth redirect. The Vercel project serving the staging origin still uses `APP_ENV=staging` and only staging credentials. Set `DATABASE_CA_CERT` to the provider's PEM CA for a database endpoint that uses a private trust root. The database client verifies the server certificate and hostname. [Supabase SSL configuration](https://supabase.com/docs/guides/platform/ssl-enforcement)

For the hosted staging API, use the Supabase transaction pooler from the project's Connect panel with the restricted runtime login. `apps/web/vercel.json` places Vercel functions in Mumbai (`bom1`), the same region as the staging database. [Vercel function regions](https://vercel.com/docs/functions/configuring-functions/region)

## Stage a candidate

1. Record the reviewed Git SHA. In the authorized staging project, back up first, inspect the pending migration SQL in order, verify the linked project reference, and preview the plan with `supabase db push --dry-run`. Apply reviewed migrations with `supabase db push`. Capture `supabase migration list` output. The latest repository migration is `20261203043300_pause_auth_email.sql`.
2. Configure the staging Supabase Site URL to its web origin and allow the exact `/auth/confirmed` URL. For the GitHub beta, preview with `supabase config diff --remote=btmlwcojijrhazmqmtoc --workdir supabase/staging-auth`, then use `config push` with the same arguments. This enables immediate signup and opts the staging project into the Auth hook that rejects outbound authentication mail. After installation, run [the Android beta signup flow](../apps/mobile/test/maestro/github-beta-signup.yaml) with a unique disposable learner. Verify sign-in after restart, recovery rejection, and deletion.
3. Provision disposable staging learner, editor and reviewer identities using the staging Auth admin interface. Grant staff roles with the trusted `prep.set_staff_role` operation. Use the editor and reviewer screens to publish a synthetic math question and mock. Use a distinctive fixture title. The two launch mocks remain subject to content review.
4. Set `PREP_STAGING_API_URL`, `PREP_STAGING_SUPABASE_URL`, `PREP_STAGING_PUBLISHABLE_KEY`, `PREP_STAGING_LEARNER_EMAIL`, `PREP_STAGING_LEARNER_PASSWORD`, and `PREP_STAGING_MOCK_TITLE`. If production origins are already assigned, set `PREP_PRODUCTION_API_URL` and `PREP_PRODUCTION_SUPABASE_URL` to check for overlap. Run `node apps/web/test/verify-staging.mjs`. Confirm that the staging database project and deployed commit match the release record.
5. Run the **Android staging APK** GitHub Actions workflow on the reviewed commit, or run `npx.cmd eas-cli@27.11.0 build --platform android --profile staging` from `apps/mobile` using the same Expo project and preview environment. Install its APK on a clean Android device. Record its device, OS, app/build version, artifact link and SHA256. Validate offline expiry, account deletion, and the environment's auth behavior before release.
6. For production, use a verified SMTP sender and the [OTP recovery template](../supabase/templates/recovery.html). Test confirmation links and one-time codes with a disposable mailbox outside the project team. After staging passes, review production secrets, migrations and signing. Run `npx.cmd eas-cli build --platform android --profile production` and record the AAB link and fingerprint. Keep production submission and rollout pending owner approval. [Supabase SMTP guide](https://supabase.com/docs/guides/auth/auth-smtp) · [EAS APK and AAB options](https://docs.expo.dev/eas/json/#buildtype)

### GitHub APK workflow

The mobile manifest links to the owned Expo project `@rifatpriyo/bangla-mock-prep`. Its `preview` environment holds the HTTPS staging origins and Supabase publishable key. [Expo project](https://expo.dev/accounts/rifatpriyo/projects/bangla-mock-prep)

Set the GitHub `staging` environment variables `EAS_PROJECT_ID`, `EAS_PROJECT_OWNER`, `PREP_STAGING_MOCK_TITLE`, and optionally `PREP_STAGING_TOPIC` (defaults to `math`). Enter `EXPO_TOKEN`, `PREP_STAGING_LEARNER_EMAIL`, and `PREP_STAGING_LEARNER_PASSWORD` as environment secrets. Set `PREP_PRODUCTION_API_URL` and `PREP_PRODUCTION_SUPABASE_URL` for the isolation check when those origins are assigned. Initialize the staging Android signing credentials in the owned Expo project before dispatching. Keep internal build access restricted during QA. [Expo CI builds](https://docs.expo.dev/build/building-on-ci/) · [Internal build access](https://docs.expo.dev/build/internal-distribution/)

The workflow uses the Expo `preview` environment for the API, site, Supabase origin, and publishable key during both the smoke check and the build. It uploads `bangla-mock-prep-staging.apk` and `SHA256SUMS.txt` to the workflow run and records the commit and EAS build ID. After the clean-device QA passes, attach that same APK and checksum to a draft GitHub release for owner review.

## Diagnose timed mock sync

Record app version, environment, UTC time, attempt ID and visible state. Keep the app installed while the device still shows local-only answers. Check `/api/health`, Auth availability, request status and whether the device reconnects and reopens the same attempt. Inspect timing and receipt metadata through an authorized operator connection.

```sql
select id, mock_revision_id, deadline, completed_at, final_result is not null as graded
from prep.attempts where id = :attempt_id;

select operation_id, question_id, outcome, received_at
from prep_private.answer_operations
where attempt_id = :attempt_id order by received_at, operation_id;
```

Compare `received_at` to the stored deadline. `accepted` made it to grading, `stale` lost to a newer device edit, `late` reached the server after the deadline, and `closed` reached a finalized attempt. A missing receipt may still be queued on the device. Ask the learner to reconnect and reopen before diagnosing cache corruption. Avoid exporting answers, tokens, or raw mentor messages.

## Disable the mentor

Set `MENTOR_ENABLED=false` on the affected web service and restart or redeploy it. Request a mentor explanation from a reviewed question using a synthetic account. Verify approved content is returned with `source: approved` and `fallbackReason: unconfigured`. Re-enable only after the provider or evaluation issue is resolved.

## Rehearse a restore in isolation

Use the provider snapshot or an encrypted logical backup. Provision a separate restored project with matching PostgreSQL major version, extensions, and Supabase roles. Use the provider restore-to-new-project workflow for hosted snapshots. For a logical backup, verify the isolated target URL and then use `pg_restore --list backup.dump` and `pg_restore --exit-on-error --no-owner --dbname "$env:PREP_ISOLATED_RESTORE_DB_URL" backup.dump` with the correct preprovisioned roles and schema baseline. Restore with messaging and external credentials isolated. Reapply any approved deletion requests made since the snapshot before reconnecting clients. Compare migration versions and counts, and run sign-in, catalog, timed submit, role boundaries and deletion checks with synthetic accounts. Record the restore point and time to recover. [Supabase backup and restore](https://supabase.com/docs/guides/platform/backups)

## Roll back a release

Halt the rollout. Roll the web service back to the prior artifact only if that artifact remains compatible with the current schema and attempt payloads. Keep database migrations forward-compatible during the rollout. Prefer a reviewed corrective migration to dropping revision or attempt data. A full database restore requires incident approval and a plan for writes and deletion requests since the recovery point. For an Android rollout already installed, build the prior compatible code with a higher Android version code for the replacement update. Recheck health and one synthetic timed attempt before reopening rollout. Confirm mentor configuration separately.
