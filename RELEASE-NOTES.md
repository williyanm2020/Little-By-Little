# Little by Little v0.9

Based on the supplied GitHub ZIP (commit faf50f8bb11e03779b33b3bb1d591aff37b910fb). v0.10 includes v0.9. Existing authentication, PostgreSQL schema, API paths and JSON journal format remain compatible; resolvedZone and zoneUpdatedAt are optional profile fields.

## Changes
- Personal profile appears first in Settings; Shared journal is optional and collapsed for solo users.
- Each account shares its detected IANA time zone when Automatic is selected; paired clocks and dates use the respective account's time zone. Until the partner opens an updated app, unknown automatic zones are explicitly labeled UTC.
- Calendar highlights both current dates; local date and clock refresh on foreground and periodically. An open recording editor retains its date with a notice.
- Pending saved journal changes are copied to localStorage and retried; conflicts preserve the draft and offer export/discard, not automatic merge. Private local recovery data is not encrypted by the app. Opening the app still requires internet.
- Versioned asset URLs and service worker update settings; no new database migration.

## Testing the release

- Use the GitHub branch `release/v0.9` to test this version independently. If Netlify branch deployments are enabled, check which database the deployment uses before testing.
- After opening the updated app online, check the version in Settings. Confirm that both accounts have opened the updated app before testing shared automatic time zones.

## Acceptance checklist
- Two accounts, both Automatic, devices configured in different zones: open each account on its own device; refresh the other. Compare local clocks/dates and time-zone captions; test near midnight. Check manual zone selection and calendar highlights. A partner who has not yet shared a zone is labeled UTC fallback.
- Solo Settings: personal profile first, invitations hidden under Shared journal.
- Add and complete a plan; verify today's actual record and undo without deleting unrelated manual records.
- After loading online, disconnect, edit a diary record or save a plan, wait for pending status, reconnect and reopen. Verify pending edits recover; use a test account. Unsubmitted plan drafts are not recovery records.
- On two devices signed into one test account, make competing edits: verify conflict warning and export the local draft before choosing discard. No automatic merge. Do not test with irreplaceable records.
- Verify old records, paired sharing, Journal, Journey and JSON export still work.

## Verification

The SQLite account integration test passed on Node.js 24. Release checks covered local dates in different time zones, the calendar markers, and preservation of local edits when a revision conflict is detected. Safari, iPhone, and Netlify/PostgreSQL still need testing.

## Local development
Node.js 24 is specified by the project. Run `npm test` and `node server/index.js` from the root, then open http://localhost:3000. For PostgreSQL/Netlify deployment follow README.md. The local test uses the built-in SQLite module.
