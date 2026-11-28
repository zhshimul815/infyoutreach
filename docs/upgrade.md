# Upgrading infyOutreach

## Before anything: back up

1. In infyOutreach, go to **Settings → Export** and download a full export (projects, contacts, campaigns, messages, links). Store it somewhere that is not only inside the instance.
2. Optionally snapshot the database directly:

```bash
npx wrangler d1 export infyoutreach-db --remote --output=./infyoutreach-backup.sql
```

Do not skip this. Migrations are written to be safe, but "written to be safe" is not a backup.

## Upgrade steps

```bash
# 1. Pull the new version
git pull

# 2. Install any changed dependencies
npm install

# 3. Apply database migrations to the remote D1 database
npx wrangler d1 migrations apply infyoutreach-db --remote

# 4. Redeploy
npm run deploy
```

## After deploying

- Open the dashboard and confirm the version shown in Settings matches the release you deployed.
- Check the mailbox health strip — an upgrade is a good moment to catch a revoked OAuth token.
- Send one test email per connected provider (Settings → Providers → Test connection).
- Review `CHANGELOG.md` for anything marked as a behaviour change, especially around sending caps, webhook payloads or API responses.

## If something goes wrong

- **Migration failed:** do not re-run blindly. Read the error, check `npx wrangler d1 migrations list infyoutreach-db --remote` to see what applied, and restore from your SQL export if the database is in a partial state.
- **App broken after deploy:** redeploy the previous commit (`git checkout <previous-tag>` then `npm run deploy`) while you diagnose. Your data is in D1/R2 and is not touched by a code rollback unless a migration already ran — which is why the backup comes first.
- **Secrets:** upgrades never require re-entering `APP_SECRET` or provider credentials. If a release ever changes that, the changelog will say so in its upgrade notes before you start.
