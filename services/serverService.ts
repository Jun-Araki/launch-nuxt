import type {
  Server,
  Site,
  Database,
  DatabaseUser,
  Service,
  Cron,
  QueueDaemon,
  FirewallRule,
  SSHKey,
  ConnectedServerProvider,
  Task,
  ProvisionStatus,
  LoadBalancerUpstream,
  LoadBalancerBackend,
  UpstreamHealthResponse,
  CheckDomainResponse,
  CertificateStatusResult,
} from "~/types";
import type { ApiResponse } from "~/composables/useApi";

export interface CreateServerOptions {
  phpVersions: Record<string, string>;
  databaseTypes: Record<string, string>;
  serverTypes: Record<string, string>;
  operatingSystems: Record<string, string>;
  plans: Record<
    string,
    {
      plans: { value: string; title: string; regions?: string[] }[];
      regions: { value: string; title: string }[];
    }
  >;
  canCreateServer: boolean;
}

export interface CreateServerData {
  provisioning_scripts?: import("~/utils/provisioningScripts").ProvisioningScript[];
  name: string;
  service_provider: string;
  server_provider_id?: string;
  region?: string;
  plan?: string;
  type?: string;
  operating_system?: string;
  database?: string;
  php?: string;
  ssh_keys?: string[];
  ip?: string;
  port?: string;
  install_agent?: boolean;
}

export interface SystemUpdateSettings {
  enabled: boolean;
  schedule: string;
  notifications: boolean;
}

interface SystemUpdatePackage {
  name: string;
  version: string;
}

export interface SystemUpdateStatus extends SystemUpdateSettings {
  supported: boolean;
  updater_installed?: boolean;
  timer_active: boolean;
  native_enabled: boolean;
  running: boolean;
  reboot_required: boolean;
  security_patches_this_month: number;
  last_run: {
    finished_at: string;
    packages: SystemUpdatePackage[];
    status: "succeeded" | "failed";
  } | null;
  recently_updated: SystemUpdatePackage[];
}

export interface ServerRestartStatus {
  status:
    | "idle"
    | "queued"
    | "restarting"
    | "verifying"
    | "succeeded"
    | "failed";
  requested_at?: string;
  completed_at?: string;
  message?: string;
  can_verify?: boolean;
}

/**
 * Server service for handling all server-related API calls
 */
export const serverService = {
  /**
   * Get all servers
   */
  list: () => {
    const { get } = useApi();
    return get<ApiResponse<Server[]>>("/servers");
  },

  /**
   * Get a single server by ID
   */
  get: (id: string) => {
    const { get } = useApi();
    return get<ApiResponse<Server>>(`/servers/${id}`);
  },

  /**
   * Get create server options (plans, regions, etc.)
   */
  getCreateOptions: () => {
    const { get } = useApi();
    return get<ApiResponse<CreateServerOptions>>("/servers/create-options");
  },

  /**
   * Create a new server
   */
  create: (data: CreateServerData) => {
    const { post } = useApi();
    return post<ApiResponse<Server>>("/servers", {
      name: data.name,
      provider: data.service_provider,
      credential_id: data.server_provider_id,
      region: data.region,
      size: data.plan,
      type: data.type,
      operating_system: data.operating_system,
      database_type: data.database,
      php_version: data.php,
      ssh_key_ids: data.ssh_keys,
      ip: data.ip,
      port: data.port ? parseInt(data.port, 10) : undefined,
      install_agent: data.install_agent,
      provisioning_scripts: data.provisioning_scripts,
    });
  },

  /**
   * Update a server
   */
  update: (id: string, data: Partial<Server>) => {
    const { put } = useApi();
    return put<ApiResponse<Server>>(`/servers/${id}`, data);
  },

  /**
   * Delete a server
   */
  delete: (id: string) => {
    const { delete: del } = useApi();
    return del<ApiResponse<null>>(`/servers/${id}`);
  },

  systemUpdates: {
    get: (id: string) => {
      const { get } = useApi();
      return get<ApiResponse<SystemUpdateStatus>>(
        `/servers/${id}/system-updates`,
      );
    },
    save: (id: string, settings: SystemUpdateSettings) => {
      const { put } = useApi();
      return put<ApiResponse<SystemUpdateStatus>>(
        `/servers/${id}/system-updates`,
        settings,
      );
    },
    repair: (id: string) => {
      const { post } = useApi();
      return post<ApiResponse<SystemUpdateStatus>>(
        `/servers/${id}/system-updates/repair`,
      );
    },
    retry: (id: string) => {
      const { post } = useApi();
      return post<ApiResponse<SystemUpdateStatus>>(
        `/servers/${id}/system-updates/retry`,
      );
    },
    logs: (id: string) => {
      const { get } = useApi();
      return get<ApiResponse<{ logs: string }>>(
        `/servers/${id}/system-updates/logs`,
      );
    },
  },

  /**
   * Reboot a server
   */
  reboot: (id: string) => {
    const { post } = useApi();
    return post<ApiResponse<null>>(`/servers/${id}/reboot`);
  },
  rebootStatus: (id: string) => {
    const { get } = useApi();
    return get<ApiResponse<ServerRestartStatus>>(`/servers/${id}/reboot`);
  },
  verifyReboot: (id: string) => {
    const { post } = useApi();
    return post<ApiResponse<ServerRestartStatus>>(
      `/servers/${id}/reboot/verify`,
    );
  },

  /**
   * Retry provisioning a failed server
   */
  retryProvision: (id: string) => {
    const { post } = useApi();
    return post<ApiResponse<null>>(`/servers/${id}/retry-provision`);
  },

  getProvisionCommand: (id: string) => {
    const { post } = useApi();
    return post<ApiResponse<{ command: string }>>(
      `/servers/${id}/provision-command`,
    );
  },

  /** Retry the SSH connection when automatic provisioning could not start. */
  tryConnection: (id: string) => {
    const { post } = useApi();
    return post<ApiResponse<null>>(`/servers/${id}/try-connection`);
  },

  /**
   * Get provision status for a server
   */
  getProvisionStatus: (id: string) => {
    const { get } = useApi();
    return get<ApiResponse<ProvisionStatus>>(`/servers/${id}/provision-status`);
  },

  // Tasks
  tasks: {
    list: (serverId: string) => {
      const { get } = useApi();
      return get<ApiResponse<Task[]>>(`/servers/${serverId}/tasks`);
    },
    getLatest: (serverId: string) => {
      const { get } = useApi();
      return get<ApiResponse<Task>>(`/servers/${serverId}/tasks/latest`);
    },
  },

  // Sites
  sites: {
    list: (serverId: string) => {
      const { get } = useApi();
      return get<ApiResponse<Site[]>>(`/servers/${serverId}/sites`);
    },
    checkCertificate: (serverId: string, siteId: string) => {
      const { get } = useApi();
      return get<ApiResponse<CertificateStatusResult>>(
        `/servers/${serverId}/sites/${siteId}/certificate`,
      );
    },
    retryCertificate: (serverId: string, siteId: string) => {
      const { post } = useApi();
      return post<ApiResponse<null>>(
        `/servers/${serverId}/sites/${siteId}/certificate/retry`,
      );
    },
  },

  // Databases
  databases: {
    list: (serverId: string) => {
      const { get } = useApi();
      return get<ApiResponse<Database[]>>(`/servers/${serverId}/databases`);
    },
    create: (serverId: string, name: string) => {
      const { post } = useApi();
      return post<ApiResponse<Database>>(`/servers/${serverId}/databases`, {
        name,
      });
    },
    delete: (serverId: string, databaseId: string) => {
      const { delete: del } = useApi();
      return del<ApiResponse<null>>(
        `/servers/${serverId}/databases/${databaseId}`
      );
    },
  },

  // Database Users
  databaseUsers: {
    list: (serverId: string) => {
      const { get } = useApi();
      return get<ApiResponse<DatabaseUser[]>>(
        `/servers/${serverId}/database-users`
      );
    },
    create: (
      serverId: string,
      data: { name: string; password: string; databases?: string[] }
    ) => {
      const { post } = useApi();
      return post<ApiResponse<DatabaseUser>>(
        `/servers/${serverId}/database-users`,
        data
      );
    },
    delete: (serverId: string, userId: string) => {
      const { delete: del } = useApi();
      return del<ApiResponse<null>>(
        `/servers/${serverId}/database-users/${userId}`
      );
    },
  },

  // Services (PHP, MySQL, etc.)
  services: {
    list: (serverId: string) => {
      const { get } = useApi();
      return get<ApiResponse<Service[]>>(`/servers/${serverId}/services`);
    },
    restart: (serverId: string, serviceId: string) => {
      const { post } = useApi();
      return post<ApiResponse<null>>(
        `/servers/${serverId}/services/${serviceId}/restart`
      );
    },
  },

  // Cron Jobs
  crons: {
    list: (serverId: string) => {
      const { get } = useApi();
      return get<ApiResponse<Cron[]>>(`/servers/${serverId}/crons`);
    },
    create: (
      serverId: string,
      data: { command: string; expression: string; user?: string }
    ) => {
      const { post } = useApi();
      return post<ApiResponse<Cron>>(`/servers/${serverId}/crons`, data);
    },
    delete: (serverId: string, cronId: string) => {
      const { delete: del } = useApi();
      return del<ApiResponse<null>>(`/servers/${serverId}/crons/${cronId}`);
    },
  },

  // Daemons
  daemons: {
    list: (serverId: string) => {
      const { get } = useApi();
      return get<ApiResponse<QueueDaemon[]>>(`/servers/${serverId}/daemons`);
    },
    create: (
      serverId: string,
      data: {
        command: string;
        directory?: string;
        user?: string;
        processes?: number;
      }
    ) => {
      const { post } = useApi();
      return post<ApiResponse<QueueDaemon>>(`/servers/${serverId}/daemons`, data);
    },
    restart: (serverId: string, daemonId: string) => {
      const { post } = useApi();
      return post<ApiResponse<null>>(
        `/servers/${serverId}/daemons/${daemonId}/restart`
      );
    },
    delete: (serverId: string, daemonId: string) => {
      const { delete: del } = useApi();
      return del<ApiResponse<null>>(`/servers/${serverId}/daemons/${daemonId}`);
    },
  },

  // Firewall Rules
  firewall: {
    list: (serverId: string) => {
      const { get } = useApi();
      return get<ApiResponse<FirewallRule[]>>(
        `/servers/${serverId}/firewall-rules`
      );
    },
    create: (
      serverId: string,
      data: { name: string; port: string; from_ipv4?: string }
    ) => {
      const { post } = useApi();
      return post<ApiResponse<FirewallRule>>(
        `/servers/${serverId}/firewall-rules`,
        data
      );
    },
    delete: (serverId: string, ruleId: string) => {
      const { delete: del } = useApi();
      return del<ApiResponse<null>>(
        `/servers/${serverId}/firewall-rules/${ruleId}`
      );
    },
  },

  // SSH Keys
  sshKeys: {
    list: (serverId: string) => {
      const { get } = useApi();
      return get<ApiResponse<SSHKey[]>>(`/servers/${serverId}/ssh-keys`);
    },
    create: (
      serverId: string,
      data: { name: string; public_key: string }
    ) => {
      const { post } = useApi();
      return post<ApiResponse<SSHKey>>(`/servers/${serverId}/ssh-keys`, data);
    },
    delete: (serverId: string, keyId: string) => {
      const { delete: del } = useApi();
      return del<ApiResponse<null>>(`/servers/${serverId}/ssh-keys/${keyId}`);
    },
  },

  // Load Balancer
  loadBalancer: {
    checkDomain: (serverId: string, address: string) => {
      const { get } = useApi();
      return get<ApiResponse<CheckDomainResponse>>(
        `/servers/${serverId}/upstreams/check-domain?address=${encodeURIComponent(address)}`
      );
    },

    // Upstreams
    upstreams: {
      list: (serverId: string) => {
        const { get } = useApi();
        return get<ApiResponse<LoadBalancerUpstream[]>>(
          `/servers/${serverId}/upstreams`
        );
      },
      get: (serverId: string, upstreamId: string) => {
        const { get } = useApi();
        return get<ApiResponse<LoadBalancerUpstream>>(
          `/servers/${serverId}/upstreams/${upstreamId}`
        );
      },
      create: (
        serverId: string,
        data: {
          name: string;
          address: string;
          port?: number;
          tls_setting?: string;
          lb_policy: string;
          health_check_path?: string;
          health_check_interval?: string;
          health_check_timeout?: string;
          auto_add_existing_sites?: boolean;
        }
      ) => {
        const { post } = useApi();
        return post<ApiResponse<LoadBalancerUpstream>>(
          `/servers/${serverId}/upstreams`,
          data
        );
      },
      update: (
        serverId: string,
        upstreamId: string,
        data: {
          name?: string;
          lb_policy?: string;
          health_check_path?: string;
          health_check_interval?: string;
          health_check_timeout?: string;
        }
      ) => {
        const { put } = useApi();
        return put<ApiResponse<LoadBalancerUpstream>>(
          `/servers/${serverId}/upstreams/${upstreamId}`,
          data
        );
      },
      delete: (serverId: string, upstreamId: string) => {
        const { delete: del } = useApi();
        return del<ApiResponse<null>>(
          `/servers/${serverId}/upstreams/${upstreamId}`
        );
      },
      health: (serverId: string, upstreamId: string) => {
        const { get } = useApi();
        return get<ApiResponse<UpstreamHealthResponse>>(
          `/servers/${serverId}/upstreams/${upstreamId}/health`
        );
      },
      triggerHealthCheck: (serverId: string, upstreamId: string) => {
        const { post } = useApi();
        return post<ApiResponse<null>>(
          `/servers/${serverId}/upstreams/${upstreamId}/health-check`
        );
      },
    },

    // Backends
    backends: {
      list: (serverId: string, upstreamId: string) => {
        const { get } = useApi();
        return get<ApiResponse<LoadBalancerBackend[]>>(
          `/servers/${serverId}/upstreams/${upstreamId}/backends`
        );
      },
      add: (
        serverId: string,
        upstreamId: string,
        data: { site_id: string; port?: number }
      ) => {
        const { post } = useApi();
        return post<ApiResponse<LoadBalancerBackend>>(
          `/servers/${serverId}/upstreams/${upstreamId}/backends`,
          data
        );
      },
      update: (
        serverId: string,
        upstreamId: string,
        backendId: string,
        data: { port?: number; is_down?: boolean }
      ) => {
        const { put } = useApi();
        return put<ApiResponse<LoadBalancerBackend>>(
          `/servers/${serverId}/upstreams/${upstreamId}/backends/${backendId}`,
          data
        );
      },
      remove: (serverId: string, upstreamId: string, backendId: string) => {
        const { delete: del } = useApi();
        return del<ApiResponse<null>>(
          `/servers/${serverId}/upstreams/${upstreamId}/backends/${backendId}`
        );
      },
      toggleDown: (serverId: string, upstreamId: string, backendId: string) => {
        const { post } = useApi();
        return post<ApiResponse<LoadBalancerBackend>>(
          `/servers/${serverId}/upstreams/${upstreamId}/backends/${backendId}/toggle-down`
        );
      },
    },
  },
};

/**
 * Server providers service
 */
export interface ContaboVPS {
  id: string;
  name: string;
  ip?: string;
  region: string;
  plan: string;
  status: string;
  os_type: string;
  can_import: boolean;
  imported_server_id?: string;
}

export const serverProviderService = {
  list: () => {
    const { get } = useApi();
    return get<ApiResponse<ConnectedServerProvider[]>>("/server-providers");
  },

  connect: (provider: string, credentials: Record<string, string>) => {
    const { post } = useApi();
    return post<ApiResponse<ConnectedServerProvider>>("/server-providers", {
      provider,
      ...credentials,
    });
  },

  listContaboInstances: (accountId: string, page: number) => {
    const { get } = useApi();
    return get<
      ApiResponse<{
        instances: ContaboVPS[];
        page: number;
        total_pages: number;
      }>
    >(`/server-providers/${accountId}/contabo/instances?page=${page}`);
  },

  importContaboInstance: (
    accountId: string,
    data: {
      instance_id: string;
      type: string;
      operating_system: string;
      port: number;
    },
  ) => {
    const { post } = useApi();
    return post<ApiResponse<Server>>(
      `/server-providers/${accountId}/contabo/import`,
      data,
    );
  },

  disconnect: (id: number) => {
    const { delete: del } = useApi();
    return del<ApiResponse<null>>(`/server-providers/${id}`);
  },
};

/**
 * SSH Keys service (user level)
 */
export const sshKeyService = {
  list: (globalOnly = false) => {
    const { get } = useApi();
    const query = globalOnly ? "?global=true" : "";
    return get<ApiResponse<SSHKey[]>>(`/ssh-keys${query}`);
  },

  create: (data: { name: string; public_key: string; is_global?: boolean }) => {
    const { post } = useApi();
    return post<ApiResponse<SSHKey>>("/ssh-keys", data);
  },

  delete: (id: string) => {
    const { delete: del } = useApi();
    return del<ApiResponse<null>>(`/ssh-keys/${id}`);
  },
};
