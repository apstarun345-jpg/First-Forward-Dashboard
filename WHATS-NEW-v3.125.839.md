# v3.125.839

- **Backup site removed:** the read-only "Backup site" (a separate Apps Script web app that copied the dashboard to Drive every day) is gone — its server endpoint `/api/backup/snapshot`, its "Backup site sync has stalled" alert and `google-apps-script/BACKUP_SITE.gs`. The Apps Script project itself lives in the Google account and can be deleted there.
