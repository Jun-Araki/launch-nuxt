'use strict';
const timestamp = '2026-11-30T10:00:00Z';
const team = { id: 'demo-team', user_id: 'demo-user', name: 'Launch workspace', personal_team: false, is_subscribed: true, is_owner: true, image_path: null, image_url: '', created_at: timestamp, updated_at: timestamp };
const user = { id: 'demo-user', name: 'Demo User', email: 'demo@example.test', email_verified_at: timestamp, current_team_id: team.id, current_team: team, all_teams: [team], role: 'owner', status: 'active', onboarded: true, locale: 'en', timezone: 'UTC', profile_photo_path: null, profile_photo_url: '', two_factor_confirmed_at: null, staff_role: null, created_at: timestamp, updated_at: timestamp };
const scripts = [
  { id: 'install-tools', name: 'Install monitoring tools', run_as: 'root', content: '#!/usr/bin/env bash\nset -euo pipefail\n\napt-get update\napt-get install -y htop jq ncdu\n\necho "Monitoring tools are ready"\n' },
  { id: 'disk-report', name: 'Daily disk usage report', run_as: 'local', content: '#!/usr/bin/env bash\nset -euo pipefail\n\nprintf "Disk usage on %s\\n" "$(hostname)"\ndf -h /\ndu -sh /home/captain/* 2>/dev/null || true\n' },
  { id: 'install-image-tools', name: 'Install image processing tools', run_as: 'root', content: '#!/usr/bin/env bash\nset -euo pipefail\n\napt-get update\napt-get install -y imagemagick webp\n\nconvert --version\n' },
  { id: 'app-health', name: 'Application health check', run_as: 'local', content: '#!/usr/bin/env bash\nset -euo pipefail\n\ncurl --fail --silent --show-error https://example.com/health\nprintf "\\nHealth check complete\\n"\n' },
].map((script, index) => ({ ...script, user_id: user.id, team_id: index === 3 ? null : team.id, created_at: timestamp, updated_at: timestamp }));
const server = {
  id: 'demo-server', team_id: team.id, user_id: user.id, name: 'production-web-01',
  name_with_ip: 'production-web-01 (203.0.113.24)', provider: 'digitalocean', provider_label: 'DigitalOcean',
  provider_data: { region: 'nyc3', size: 's-2vcpu-4gb' }, type: 'php', type_label: 'PHP server',
  connected: true, status: 'running', status_label: 'Running', public_ipv4: '203.0.113.24', private_ipv4: '10.10.0.24',
  operating_system: 'ubuntu_24', operating_system_label: 'Ubuntu 24.04 LTS', cpu_cores: '2', memory_in_mb: '4096', storage_in_gb: '80',
  username: 'captain', users: { root: 'root', local: 'captain' }, ssh_port: 22, working_directory: '/home/captain',
  provisioned_at: timestamp, created_at: timestamp, updated_at: timestamp, auto_update: true, progress: 100, progress_step: 'complete',
  sites_count: 0, services_count: 4, projects_count: 0, workloads_count: 0,
};
const createOptions = {
  phpVersions: { php83: 'PHP 8.3', php84: 'PHP 8.4' }, databaseTypes: { mysql80: 'MySQL 8.0', none: 'None' },
  serverTypes: { php: 'PHP server', database: 'Database', docker: 'Docker' }, operatingSystems: { ubuntu_24: 'Ubuntu 24.04 LTS' },
  plans: { digitalocean: { plans: [{ value: 's-2vcpu-4gb', title: '2 vCPU / 4 GB RAM / 80 GB SSD', regions: ['nyc3'] }], regions: [{ value: 'nyc3', title: 'New York 3' }] } }, canCreateServer: true,
};
const output = 'Preparing package index...\nFetched 12.4 MB in 2s\nReading package lists... Done\nInstalling htop, jq and ncdu...\n';
const completedOutput = output + 'Setting up htop (3.3.0)...\nSetting up jq (1.7.1)...\nSetting up ncdu (1.19)...\n\nMonitoring tools are ready\n';
const execution = {
  id: 101, script_id: scripts[0].id, server_id: server.id, server_name: server.name,
  batch_id: 'demo-batch', run_as: 'root', status: 'running', exit_code: null,
  output, started_at: timestamp, finished_at: null, created_at: timestamp,
};
const history = [
  { ...execution, id: 100, batch_id: 'previous-success', status: 'finished', exit_code: 0, output: completedOutput, finished_at: timestamp },
  { ...execution, id: 99, batch_id: 'previous-failure', status: 'failed', exit_code: 100, output: 'Preparing package index...\nTemporary failure resolving package mirror\nReview connectivity and retry the script.\n', started_at: '2026-11-29T10:00:00Z', finished_at: '2026-11-29T10:01:00Z', created_at: '2026-11-29T10:00:00Z' },
];
const crons = [
  { id: 'cron-report', server_id: server.id, source: 'saved_script', script_id: scripts[1].id, script_name: scripts[1].name, script_content: scripts[1].content, command: '/bin/bash /etc/launch/scripts/cron-report.sh', user: 'captain', expression: '0 9 * * *', frequency: '0 9 * * *', installed_at: timestamp },
  { id: 'cron-health', server_id: server.id, source: 'inline_script', script_content: scripts[3].content, command: '/bin/bash /etc/launch/scripts/cron-health.sh', user: 'captain', expression: '*/5 * * * *', frequency: '*/5 * * * *', installed_at: timestamp },
  { id: 'cron-command', server_id: server.id, source: 'command', command: 'php /home/captain/example.com/artisan schedule:run', user: 'captain', expression: '* * * * *', frequency: '* * * * *', installed_at: timestamp },
];
const responses = new Map([
  ['/actions/active', []],
  ['/auth/user', user], ['/teams', [team]], ['/platform/updates', []], ['/scripts', scripts], ['/servers', [server]],
  ['/servers/create-options', createOptions], ['/server-providers', [{ id: 'demo-provider', profile: 'Production', provider: 'digitalocean', connected: true, created_at: timestamp }]],
  ['/ssh-keys', []], ['/servers/demo-server', server], ['/servers/demo-server/sites', []], ['/servers/demo-server/crons', crons],
]);
function createSession() {
  let activeExecution = null;
  return {
    finishExecution() {
      if (!activeExecution) throw new Error('Start the sample execution first');
      activeExecution = { ...activeExecution, status: 'finished', exit_code: 0, output: completedOutput, finished_at: timestamp };
    },
    responseFor(pathname, method = 'GET', body = undefined, params = new URLSearchParams()) {
      const key = pathname.replace(/^\/mock-api(?=\/)/, '').replace(/\/$/, '');
      if (method === 'POST' && key === '/scripts/install-tools/execute') {
        if (body?.server_ids?.length !== 1 || body.server_ids[0] !== server.id || body.run_as !== 'root') {
          throw new Error('Unexpected capture execution request');
        }
        activeExecution = { ...execution };
        return { success: true, data: { batch_id: execution.batch_id, executions: [{ ...execution }] } };
      }
      if (method !== 'GET' && method !== 'HEAD') return undefined;
      if (key === '/scripts/install-tools/executions') {
        let data = activeExecution ? [activeExecution, ...history] : history;
        if (params.has('batch_id')) data = data.filter(row => row.batch_id === params.get('batch_id'));
        if (params.has('server_id')) data = data.filter(row => row.server_id === params.get('server_id'));
        if (params.get('summary') === 'true') data = data.map(row => ({ ...row, output: undefined }));
        return { success: true, data };
      }
      if (key === '/script-executions/101') return { success: true, data: activeExecution || execution };
      const previous = history.find(row => key === '/script-executions/' + row.id);
      if (previous) return { success: true, data: previous };
      return responseFor(pathname);
    },
  };
}
function responseFor(pathname) {
  const key = pathname.replace(/^\/mock-api(?=\/)/, '').replace(/\/$/, '');
  return responses.has(key) ? { success: true, data: responses.get(key) } : undefined;
}
function cookiesFor(baseURL) {
  return Object.entries({ auth_token: 'preview-token', auth_refresh_token: 'preview-refresh', current_team_id: team.id, locale: 'en', locale_preference: 'en' })
    .map(([name, value]) => ({ name, value, url: new URL(baseURL).origin, sameSite: 'Lax' }));
}
module.exports = { user, team, scripts, server, createOptions, execution, history, crons, createSession, responseFor, cookiesFor };
