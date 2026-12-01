export interface SiteQueueHealth {
  running: boolean;
  installed_at?: string | null;
  installation_failed_at?: string | null;
  last_status_check?: string | null;
  info?: { state: string } | null;
}

export function laravelWorkerFeature(command: string) {
  const verb = command.match(/\bartisan["']?\s+([\w:-]+)/)?.[1];
  switch (verb) {
    case "queue:work":
    case "queue:listen":
      return "queue";
    case "schedule:run":
    case "schedule:work":
      return "scheduler";
    case "horizon":
      return "horizon";
    case "inertia:start-ssr":
      return "inertia";
    case "reverb:start":
      return "reverb";
  }
}

export function siteQueueStatus(
  queue: SiteQueueHealth,
  siteInstalled: boolean,
) {
  if (queue.installation_failed_at) return "installationFailed";
  if (!queue.installed_at)
    return siteInstalled ? "installing" : "awaitingDeployment";
  if (queue.running) return "running";
  const state = queue.info?.state?.toUpperCase();
  if (!queue.last_status_check || state === "STARTING") return "starting";
  if (state === "FATAL" || state === "BACKOFF" || state === "EXITED")
    return "failed";
  return "stopped";
}
