---
title: Cron Jobs
description: Schedule commands and Bash scripts on your servers
---

Cron jobs run commands or Bash scripts automatically at specified intervals. Launch manages the installed jobs and their output from your server's **Schedulers** tab.

## Creating a Cron Job

1. Open your server's **Schedulers** tab.
2. Click **Create Scheduler**.
3. Under **What to run**, choose a source:

   | Source           | What it runs                                                                                         |
   | ---------------- | ---------------------------------------------------------------------------------------------------- |
   | **Command**      | A single command, such as `php /home/captain/example.com/artisan schedule:run`.                      |
   | **Saved script** | A copy of a script from your personal or team script library. Review its Bash preview before saving. |
   | **Inline Bash**  | A multiline Bash script written directly in the shell editor for this job.                           |

4. Choose the **User**. The job runs as this Unix user and needs that user's permissions to access files and execute commands.
5. Choose a **Frequency**, or enter a **Custom Expression**. Times use the server's time zone.
6. Click **Create** and confirm. Launch installs the job on the server; its status shows installation progress or a failure.

You can also open the server's **Scripts** tab and click **Schedule** beside a saved script. The scheduler opens with that script selected and its default execution user applied; you can change the user before saving.

## Saved Script Copies

A scheduled job stores its own copy of the selected script. Editing or deleting the original script in the library does not silently change an existing schedule.

When editing a saved-script job:

- Changing only the user or schedule keeps the existing copy.
- **Use latest library version** explicitly replaces the copy with the current library version when you save.
- Selecting a different saved script replaces the copy when you save.
- **Edit as inline script** lets you customise the copy for this job without modifying the library.

Use **Scripts** to manage reusable scripts across servers or run one manually from a server's **Scripts** tab. Setup scripts selected when creating a server run during provisioning; create a scheduler when you want repeated execution after provisioning.

## Cron Schedule Syntax

Cron uses five space-separated fields, in this order:

| Position | Field        | Values           |
| -------- | ------------ | ---------------- |
| 1        | Minute       | 0–59             |
| 2        | Hour         | 0–23             |
| 3        | Day of month | 1–31             |
| 4        | Month        | 1–12             |
| 5        | Day of week  | 0–6; Sunday is 0 |

For example, `30 9 * * 1-5` runs at 09:30 every weekday in the server's time zone.

## Common Schedules

| Schedule              | Expression    | Description                     |
| --------------------- | ------------- | ------------------------------- |
| Every minute          | `* * * * *`   | Runs every minute               |
| Every 5 minutes       | `*/5 * * * *` | Runs every 5 minutes            |
| Every hour            | `0 * * * *`   | Runs at the start of every hour |
| Every day at midnight | `0 0 * * *`   | Runs daily at 00:00             |
| Every day at noon     | `0 12 * * *`  | Runs daily at 12:00             |
| Every Monday          | `0 0 * * 1`   | Runs every Monday at midnight   |
| First of month        | `0 0 1 * *`   | Runs at midnight on the 1st     |
| Every weekday         | `0 9 * * 1-5` | Runs at 9 AM, Monday–Friday     |

## Example Cron Jobs

Replace the example paths with paths on your server, and choose a user with access to them.

### Laravel Scheduler

Choose **Command**:

```bash
php /home/captain/example.com/artisan schedule:run
```

Schedule: `* * * * *`.

### Application Maintenance

Choose **Inline Bash** and write:

```bash
#!/bin/bash
set -e

cd /home/captain/example.com
php artisan cache:clear
printf 'Maintenance completed at %s\n' "$(date -Is)"
```

Schedule: `0 */6 * * *` (every six hours).

Saved and inline scripts are installed as Bash files, so multiline content, heredocs, and `%` characters stay inside the script. A **Command** is placed directly in the cron entry; escape literal `%` characters there as `\%`.

## Managing Cron Jobs

### Viewing Jobs

The **Schedulers** tab lists each command or script name, source type, Unix user, schedule, installation status, and installation time.

### Editing Jobs

1. Choose **Edit** from the job's actions.
2. Change its content, source, user, or schedule.
3. Click **Update** and confirm.

Launch reinstalls the updated job on the server. Check its status to confirm the update succeeded. Changing between a command and a script also updates the installed script file as needed.

### Deleting Jobs

Choose **Delete** and complete the confirmation. Launch removes the schedule and its managed script file, if present, from the server. This does not delete the original library script.

## Output and Logging

Launch redirects a scheduled job's standard output and errors to its managed log. Choose **View Logs** from the job's actions to inspect the output and installation logs. Output that your command redirects elsewhere, including `/dev/null`, will not appear in that log.

Cron runs on the server independently of your browser. Its executions use the scheduler's logs; the manual script execution history is for runs started through **Scripts**.

## Best Practices

1. **Use absolute paths** for executables and files, or explicitly change to the required working directory.
2. **Set required environment variables** in the script. Cron does not load your interactive shell profile.
3. **Test with the same Unix user** that will run the scheduled job.
4. **Avoid overlapping executions** by choosing an appropriate interval or adding a lock such as `flock` to your command or script.
5. **Set timeouts** for tasks that could run indefinitely, and review their output when troubleshooting.
