/** Observe worker executions. Closing a connection never stops the script. */
import { getCurrentInstance, onUnmounted, readonly, ref } from "vue";

interface ExecutionState {
  id: number;
  serverId: string;
  serverName: string;
  status: "pending" | "running" | "finished" | "failed";
  exitCode: number | null;
  output: string;
  ws: WebSocket | null;
}

export const useScriptExecution = () => {
  const config = useRuntimeConfig();
  const { token } = useAuth();
  const { getCurrentTeamId } = useApi();
  const { getEffectiveLocale } = useLocalePreference();
  const executions = ref<Map<number, ExecutionState>>(new Map());

  const disconnectExecution = (executionId: number) => {
    const state = executions.value.get(executionId);
    if (state?.ws) {
      state.ws.onmessage = null;
      state.ws.close();
      state.ws = null;
    }
  };

  const connectExecution = (
    executionId: number,
    serverId: string,
    serverName: string,
    onOutput?: (output: string) => void,
    onStatusChange?: (status: string, exitCode?: number) => void,
  ) => {
    disconnectExecution(executionId);
    const state: ExecutionState = {
      id: executionId,
      serverId,
      serverName,
      status: "pending",
      exitCode: null,
      output: "",
      ws: null,
    };
    const params = new URLSearchParams({
      executionId: String(executionId),
      token: token.value || "",
      locale: getEffectiveLocale(),
    });
    const teamId = getCurrentTeamId();
    if (teamId) params.set("team_id", teamId);
    const ws = new WebSocket(
      `${config.public.wsBase}/scripts/execute?${params}`,
    );
    const publishOutput = (chunk: string) => {
      state.output += chunk;
      executions.value.set(executionId, { ...state });
      // Send the full connection transcript: the observer replays on connect.
      onOutput?.(state.output);
    };
    ws.onmessage = (event) => {
      let msg: Record<string, unknown> | null = null;
      try {
        msg = JSON.parse(event.data);
      } catch {
        /* Legacy raw output. */
      }
      if (msg?.type === "output" && typeof msg.output === "string") {
        publishOutput(msg.output);
      } else if (msg?.type === "started" || msg?.type === "pending") {
        state.status = msg.type === "started" ? "running" : "pending";
        executions.value.set(executionId, { ...state });
        onStatusChange?.(state.status);
      } else if (
        msg?.type === "completed" &&
        (msg.status === "finished" || msg.status === "failed")
      ) {
        state.status = msg.status;
        state.exitCode =
          typeof msg.exit_code === "number" ? msg.exit_code : null;
        executions.value.set(executionId, { ...state });
        onStatusChange?.(state.status, state.exitCode ?? undefined);
      } else if (msg?.type !== "error") {
        // Valid JSON printed by a script is output too, not a control message.
        publishOutput(String(event.data));
      }
      // Observer errors do not mean the job failed; REST polling recovers it.
    };
    ws.onclose = () => {
      state.ws = null;
    };
    ws.onerror = () => {
      /* The monitor keeps polling persisted execution state. */
    };
    state.ws = ws;
    executions.value.set(executionId, state);
    return state;
  };

  const disconnectAll = () => {
    for (const [id] of executions.value) disconnectExecution(id);
    executions.value.clear();
  };
  if (getCurrentInstance()) onUnmounted(disconnectAll);
  return {
    executions: readonly(executions),
    connectExecution,
    disconnectExecution,
    disconnectAll,
    getExecution: (id: number) => executions.value.get(id),
  };
};
