---
title: Servers
description: Provision and manage servers across multiple cloud providers
---

## Supported Cloud Providers
launchctl supports the following cloud providers:

| Provider | Regions | Instance Types |
|----------|---------|----------------|
| Amazon AWS (EC2) | All AWS regions | Various EC2 instance types |
| DigitalOcean | All DO regions | Droplets |
| Linode | All Linode regions | Linodes |
| Vultr | All Vultr regions | Cloud Compute |
| Hetzner | EU & US | Cloud Servers |

## Creating a Server
### Step 1: Connect Your Provider

Before creating a server, you need to connect your cloud provider account:

1. Navigate to **Settings** → **Server Providers**
2. Click **Add Provider**
3. Select your provider and enter the required credentials:
   - **AWS**: Access Key ID and Secret Access Key
   - **DigitalOcean**: API Token
   - **Linode**: API Token
   - **Vultr**: API Key
   - **Hetzner**: API Token

### Step 2: Create a New Server

1. Navigate to **Servers** → **Create Server**
2. Select your cloud provider
3. Choose a region closest to your users
4. Select a server size based on your needs
5. Choose the operating system (Ubuntu 20.04, 22.04, or 24.04 recommended)
6. Select the server type. Choose **Docker** for Docker CE, Traefik routing, projects, applications, Compose stacks, and container databases.
7. Give your server a name
8. Click **Create Server**

### Step 3: Server Provisioning

After creation, launchctl will automatically:

1. Create the server on your cloud provider
2. Generate and store SSH key pairs
3. Install required software (PHP, MySQL, Caddy, Redis, etc.)
4. Configure firewall rules
5. Set up monitoring

Provisioning time depends on the server and selected software. Setup scripts can add to this time.

### Setup Scripts

Before creating a server, use **Setup scripts** to select saved scripts or write inline Bash in the shell editor. Add up to 20 steps and use the arrow buttons to set their execution order.

Setup scripts run after the standard software is installed and before the server becomes ready. Choose **root** for system changes or the **server user** for application files. A failure stops provisioning and appears in the provisioning logs.

Launch stores a copy of each selected script when you create the server. Later library edits do not change that setup. Retrying on the same host skips completed steps; a replacement server runs all setup steps again.

## Live resource updates

Server lists and detail pages receive live updates for server status, sites, and Docker projects. Related resource counts and deletion availability update automatically after changes. A reconnect reloads the current state from the API, so changes made while the connection was unavailable are reconciled. The admin resource views update without a manual Refresh control. Failed requests offer **Retry** or **Try again**.

Resources undergoing background deletion stay visible until the API confirms completion. Removing a site or Docker project updates its server’s counts; the server can be deleted only after all child resources are gone and its lifecycle state allows deletion.

In **Admin → Servers**, server details group hardware and system configuration, connectivity and lifecycle timestamps, and ownership. Super administrators can select **Uninstall server** or **Remove from launchctl**. From a user’s **Servers** tab, select the server name or **View server** icon to open those details in a drawer while keeping the current user tab and search.

The directory uses the same server card layout as the application. Select the **Search servers** icon at the right of the admin tabs to search across teams, then choose a result to open its detail drawer. The directory keeps the current search; reopen the palette to change or clear it.

## Server Features
### Server Types

| Type | Runtime | Primary workloads |
| --- | --- | --- |
| PHP | PHP, Caddy, optional databases | Laravel, PHP, WordPress, and static sites |
| Database | MySQL or PostgreSQL | Dedicated database hosting |
| Load balancer | Caddy | Traffic routing to application servers |
| Docker | Docker CE and Traefik | Applications, Compose stacks, and container databases |

Docker servers expose **Projects** and **Containers** tabs instead of the PHP site workflow. See [Docker Workloads](/docs/application/docker) for the complete deployment path.

### SSH Keys

Manage SSH keys for server access:

- **Add SSH Key**: Upload your public key for passwordless access
- **Remove SSH Key**: Revoke access by removing keys
- **Multiple Keys**: Add keys for team members

### Firewall Rules

Configure network security:

```
Rule Type    Port    Protocol    Action
─────────────────────────────────────────
SSH          22      TCP         Allow
HTTP         80      TCP         Allow
HTTPS        443     TCP         Allow
MySQL        3306    TCP         Block (default)
```

### Scripts

Use the global **Scripts** library to create reusable Bash scripts with syntax highlighting. Personal scripts are visible to their owner; shared scripts are available to the current team's members. The script owner can edit or delete the library entry.

The server's **Scripts** tab lets you run a saved script, create one to run, or select **Schedule** to use it in a cron job. Scripts created here are saved in the global library. Manual executions show live output and keep running after the dialog closes; execution history lets you reopen their results.

### Cron Jobs

Schedule automated tasks:

1. Open the server's **Schedulers** tab.
2. Click **Create Scheduler**.
3. Choose a command, saved script, or inline Bash script.
4. Select the Unix user and schedule, then save and confirm.

Saved scripts are copied into the job, so library edits do not change an existing schedule. See [Cron Jobs](/docs/application/servers/cron-jobs) for updating that copy and viewing scheduled output.

Example schedules:
- `* * * * *` - Every minute
- `0 * * * *` - Every hour
- `0 0 * * *` - Daily at midnight
- `0 0 * * 0` - Weekly on Sunday

### Daemons

Run background processes:

1. Go to **Server** → **Daemons**
2. Click **Add Daemon**
3. Enter the command and configuration
4. Start the daemon

### Software Management

#### PHP Versions

launchctl supports multiple PHP versions:

- PHP 7.4
- PHP 8.0
- PHP 8.1
- PHP 8.2
- PHP 8.3
- PHP 8.4

You can switch PHP versions per site or set a default for the server.

### Services

Manage installed services:

- **Caddy** - Web server
- **MySQL** - Database server
- **Redis** - Cache and queue
- **Supervisor** - Process manager

Actions available:
- Restart service
- View service status
- View service logs

## Server Monitoring
When enabled, launchctl monitors:

- **CPU Usage** - Processor utilization
- **Memory Usage** - RAM consumption
- **Disk Usage** - Storage utilization
- **Network Traffic** - Bandwidth usage

### Threshold Alerts

Configure alerts when metrics exceed thresholds:

1. Go to **Server** → **Monitoring**
2. Set threshold percentages
3. Configure notification channels

## Security Features
### Security Updates

launchctl tracks available security updates:

- View pending updates
- Enable automatic security updates
- Manual update installation

### Vulnerability Auditing

Run security audits on your servers:

1. Go to **Server** → **Security**
2. Click **Run Audit**
3. Review findings and recommendations
4. Receive results via email

## Server Actions
### Restart Server

Safely restart your server from the dashboard.

### Archive Server

Archive servers you no longer need but want to keep the configuration.

### Delete Server

Team server deletion requires removing all sites and Docker projects first. It is blocked while a server is starting, provisioning, or already being deleted.

In **Admin → Servers**, open the server and select **Uninstall server**. This action requires `super_admin` access and the exact server name. Launchctl checks SSH first. If it cannot connect, it removes the server and associated site and project records from Launchctl and shows a warning. The machine and its workloads stay in place.

For a reachable server, remove its sites and Docker projects first. On a custom server, the existing deletion flow removes its Launchctl record. On a cloud server, it requests deletion of the instance and its data through the provider API. If provider deletion fails, the server record is retained and Launchctl reports the failure.

AWS instance deletion is currently unsupported; its deletion job fails and retains the server record. Deletion cannot be undone.

### Remove from launchctl

Select **Remove from launchctl** to remove the server and its associated site and project records. This option requires `super_admin` access and the exact server name. The machine, workloads, and any provider billing stay in place. Wait for pending site uninstalls to finish before removing the server.
