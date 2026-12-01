---
title: Backups
description: Configure automated backups to cloud storage
---

launchctl provides automated backups of your databases and files to cloud storage. Verify a backup and restore before relying on a new configuration.

## Supported Storage Providers
| Provider | Description |
|----------|-------------|
| Amazon S3 | AWS S3 buckets |
| S3 Compatible | Any S3-compatible storage (Wasabi, MinIO, etc.) |
| Dropbox | Dropbox cloud storage |

## Backup Availability
Backups are available on:
- **Compact Plan**: Yes
- **Turbo Plan**: Yes
- **Hobby Plan**: No

## Connecting Storage
### Amazon S3

1. Go to **Settings** → **Backup Storage**
2. Click **Add Provider** → **Amazon S3**
3. Enter credentials:
   - **Access Key ID**
   - **Secret Access Key**
   - **Region**
   - **Bucket Name**
4. Click **Save**

#### S3 Bucket Policy

Ensure your IAM user has these permissions:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "s3:PutObject",
        "s3:GetObject",
        "s3:DeleteObject",
        "s3:ListBucket"
      ],
      "Resource": [
        "arn:aws:s3:::your-bucket/*",
        "arn:aws:s3:::your-bucket"
      ]
    }
  ]
}
```

### Dropbox

1. Go to **Settings** → **Backup Storage**
2. Click **Add Provider** → **Dropbox**
3. Authorize launchctl to access Dropbox
4. Select backup folder

## Creating Backup Jobs
### Database Backup

1. Go to **Server** → **Backups**
2. Click **Create Backup Job**
3. Configure:
   - **Name**: Descriptive name
   - **Type**: Database
   - **Databases**: Select databases to backup
   - **Storage**: Choose provider
   - **Schedule**: When to run
   - **Retention**: Days to keep backups
4. Click **Create**

### Files Backup

1. Go to **Server** → **Backups**
2. Click **Create Backup Job**
3. Configure:
   - **Name**: Descriptive name
   - **Type**: Files
   - **Paths**: Directories to backup
   - **Storage**: Choose provider
   - **Schedule**: When to run
   - **Retention**: Days to keep backups
4. Click **Create**

## Backup Schedule
### Schedule Options

| Schedule | When |
|----------|------|
| Hourly | Every hour |
| Daily | Once per day |
| Weekly | Once per week |
| Custom | Cron expression |

### Recommended Schedules

- **Databases**: Daily at 2 AM
- **Files**: Weekly on Sunday
- **Critical data**: Hourly

## Backup Retention
Configure how long to keep backups:

- **7 days**: Keep one week of backups
- **30 days**: Keep one month
- **90 days**: Keep three months
- **Custom**: Specify days

Older backups are automatically deleted.

## Manual Backups
Create an immediate backup:

1. Go to **Server** → **Backups**
2. Find the backup job
3. Click **Run Now**

## Viewing Backups
### Backup History

View all backups for a job:

- Backup time
- Size
- Status (success/failed)
- Storage location

### Backup Logs

View detailed logs:

1. Click on a backup
2. See full output
3. Review any errors

## Restoring Backups
### Download Backup

1. Go to **Server** → **Backups** → **History**
2. Find the backup
3. Click **Download**

### Restore Database

Native server backups are downloaded and restored with the database engine's
own tools. The native backup API does not expose a restore action.

For **Docker database snapshots**, open the database's **Backups** tab, select a
successful snapshot, and choose **Restore**. Review the target before confirming.
Restore requires Admin or Owner access in the selected team. The target must be
on the same server and use the same database engine; another project on that
server can be selected when it belongs to the same team.

Restore can overwrite or delete target data. Back up the target first and ensure
the application is ready for the restored schema and data. This operation is
separate from [code rollback](/docs/application/sites/deployment#rollback).

#### Archive checks and failures

The downloaded archive is fully decompressed and checked before database ingest
starts or Redis is stopped. Missing, unreadable, empty, truncated, or corrupt
archives fail before target data is changed. Keep enough free disk space for the
compressed archive and its decompressed contents.

A failed database command or lost execution connection is not reported as a
completed restore. MySQL, MariaDB, MongoDB, and Redis failures can leave
**partial changes** once ingestion starts. PostgreSQL target writes use the
transaction described below. Inspect the failure and target state before
retrying; a disconnected client is not proof that the remote operation stopped.

Archive validation detects unusable compressed data; it does not prove schema
compatibility, application correctness, or completeness of the original backup.
After a successful restore, verify the expected data and application behavior.

#### PostgreSQL existing databases

Plain SQL snapshots, including older `pg_dump` backups without cleanup
statements, are first loaded into a disposable database on the target PostgreSQL
instance. Client startup files are disabled and SQL errors stop this validation
before target writes. The validated snapshot is exported with cleanup statements
and applied to the selected target in one transaction.

Objects represented in the snapshot are replaced; unrelated target objects are
retained. The target database is not dropped or recreated. Dependencies from
objects present only in the target can prevent replacement; a SQL error rolls
back the target transaction. Review the error and dependencies before retrying.

The database account needs permission to create the temporary database
(`CREATEDB`, normally available to the managed administrator). Allow disk space
for that database and regenerated SQL as well as the downloaded and decompressed
archive. Object ownership and grants recorded in the snapshot are preserved.
Referenced roles must already exist on the target PostgreSQL instance; missing
roles fail validation before target writes. Check application permissions after
restoration. Use only trusted snapshots: loading SQL into a temporary database
does not make arbitrary SQL safe to execute.

#### MongoDB source and target

New snapshots retain the database name actually dumped, even if the backup
configuration later changes. Restore selects that recorded source namespace and
maps its collections into the chosen target database. For example, a snapshot of
`production.orders` restored into `staging` writes `staging.orders`.

Existing collections with matching mapped names are dropped and recreated from
the archive. Other target collections and unrelated databases are left intact;
this is not a full replacement of every collection in the target database.

The dashboard refuses MongoDB snapshots without recorded source identity,
full-instance snapshots, and archives missing the recorded source namespace
before writes. It cannot safely infer the original database from today's backup
settings. Source and target names must be ordinary database names; system
databases and namespace patterns are not dashboard restore targets.

**Keep an older snapshot if it contains the data you need.** Creating a new
backup after data loss does not recover that data. Use the
[manual recovery procedure](#manual-mongodb-recovery) to inspect and recover the
original archive. For future dashboard restores, configure a specific database
and create a new snapshot after recovery is complete.

#### Manual MongoDB recovery

Use this procedure when an older snapshot has no recorded source database, or
when you need one database from a full-instance archive. A database operator
must verify the original namespaces and the authorized destination before any
writes to an existing application database.

1. **Retain the original.** Preserve the original storage object and backup
   record; protect them from retention deletion. Download a working copy into a
   new private directory. Keep enough free space for the compressed file, its
   decompressed contents, and the recovery database. Validate and decompress
   the copy; stop if either command fails:

   ```bash
   umask 077
   gzip -t original.bson.gz && gzip -dc original.bson.gz > recovery.archive
   ```

2. **Prepare an isolated recovery instance.** Use a disposable MongoDB instance
   with no application traffic and no access to production databases. Use the
   original server major version and the Database Tools version that created
   the archive; confirm them from the original deployment records. If they are
   unknown or unavailable, have an operator establish a compatible recovery
   environment before proceeding. Do not assume the latest tools can safely
   read every old archive.
   See MongoDB's [restore compatibility guidance](https://www.mongodb.com/docs/database-tools/mongorestore/mongorestore-behavior-access-usage/#restore-to-matching-server-version).

3. **Inspect the original archive.** Replace `RECOVERY_HOST` and the example
   username with the isolated instance's connection details. Omitting the
   password from the URI lets the tool prompt for it. Do not point this command
   at a production server. Review the verbose output for the original
   database and collection names:

   ```bash
   mongorestore --uri='mongodb://recovery_user@RECOVERY_HOST:27017/?authSource=admin' \
     --archive=recovery.archive --dryRun --verbose
   ```

   A successful dry run does **not** prove the archive contains the requested
   database or that its documents will restore. A filter with no matches can
   finish with zero restored documents and zero failures. Confirm actual source
   namespaces, including expected empty collections, before continuing. Do not
   infer them from the snapshot filename, current settings, or the destination
   name. If the inventory is unclear, retain the archive and have an operator
   inspect it in the isolated environment. See the documented
   [dry-run and namespace options](https://www.mongodb.com/docs/database-tools/mongorestore/).

4. **Rehearse a scoped recovery.** After confirming that the archive contains
   `production`, the following example restores only that database into a new,
   empty `recovered_production` database on the isolated instance. Replace these
   example names with the verified names. First run with `--dryRun`; review the
   mapping, then remove only `--dryRun` to perform the rehearsal:

   ```bash
   mongorestore --uri='mongodb://recovery_user@RECOVERY_HOST:27017/?authSource=admin' \
     --archive=recovery.archive --nsInclude='production.*' \
     --nsFrom='production.*' --nsTo='recovered_production.*' \
     --stopOnError --dryRun --verbose
   ```

   `--nsInclude` filters the **original** namespace; `--nsFrom` and `--nsTo`
   rename it. Mapping alone is not a filter. For a full-instance archive, never
   omit the explicit source filter. Keep `admin`, `config`, `local`, and all
   unrelated application databases outside this recovery. See MongoDB's
   [scoped restore examples](https://www.mongodb.com/docs/database-tools/mongorestore/mongorestore-examples/).

5. **Verify recovered data.** Compare collections, document counts, known
   records, indexes, and collection options with the expected snapshot. Check
   the complete restore output for errors; zero documents is not proof of
   success. Test the application against the isolated recovered database before
   planning a change to its live data.

6. **Recover into the authorized target.** Back up any existing target data,
   pause application writes, and confirm the server and database with its owner.
   Repeat the reviewed scoped command with that target URI and the chosen
   database in `--nsTo`, dry-run first. Prefer a new empty target and a controlled
   application cutover. If replacing existing collections is necessary, add
   `--drop` deliberately: it replaces only the selected collections present in
   the archive; other target collections remain. Without it, existing documents
   are not overwritten. Never use a full-instance drop to recover one database.
   Remove `--dryRun` only after checking the destination and scope. A failed
   MongoDB restore can leave partial changes; inspect the result before retrying
   and verify both recovered data and unrelated namespaces afterward. See
   [MongoDB restore behavior](https://www.mongodb.com/docs/database-tools/mongorestore/mongorestore-behavior-access-usage/).

## Troubleshooting
### Backup Failed

1. Check storage credentials
2. Verify bucket/folder permissions
3. Check server disk space
4. Review backup logs

### Backup Too Large

1. Exclude unnecessary files
2. Enable compression
3. Use incremental backups
4. Increase storage quota

### Missing Backups

1. Verify backup job is enabled
2. Check schedule settings
3. Review retention policy
4. Check storage provider
