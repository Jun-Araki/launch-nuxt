import { ref } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useScriptExecution } from "../../composables/useScriptExecution";

class ObserverSocket {
  static instances: ObserverSocket[] = [];
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  close = vi.fn();
  constructor(public url: string) {
    ObserverSocket.instances.push(this);
  }
  receive(message: unknown) {
    this.onmessage?.({
      data: typeof message === "string" ? message : JSON.stringify(message),
    });
  }
}

beforeEach(() => {
  ObserverSocket.instances = [];
  vi.stubGlobal("WebSocket", ObserverSocket);
  vi.stubGlobal("useRuntimeConfig", () => ({
    public: { wsBase: "wss://example.test" },
  }));
  vi.stubGlobal("useAuth", () => ({ token: ref("token") }));
  vi.stubGlobal("useApi", () => ({ getCurrentTeamId: () => "team" }));
  vi.stubGlobal("useLocalePreference", () => ({
    getEffectiveLocale: () => "en",
  }));
});
afterEach(() => vi.unstubAllGlobals());

describe("script execution observer", () => {
  it("preserves JSON stdout and publishes complete transcripts without changing execution status", () => {
    const observer = useScriptExecution();
    const output = vi.fn();
    const status = vi.fn();
    observer.connectExecution(42, "server", "Production", output, status);
    const socket = ObserverSocket.instances[0];
    socket.receive({ type: "started", status: "running" });
    socket.receive({
      type: "output",
      output: '{"type":"error","message":"printed by script"}\n',
    });
    socket.receive('{"count":2}\n');
    socket.receive({ type: "output", output: "done\n" });
    expect(output).toHaveBeenLastCalledWith(
      '{"type":"error","message":"printed by script"}\n{"count":2}\ndone\n',
    );
    expect(observer.getExecution(42)?.status).toBe("running");
    expect(status).toHaveBeenCalledTimes(1);
    socket.receive({ type: "completed", status: "finished", exit_code: 0 });
    expect(status).toHaveBeenLastCalledWith("finished", 0);
  });

  it("keeps transport failures separate from job failures and safely replaces connections", () => {
    const observer = useScriptExecution();
    const status = vi.fn();
    observer.connectExecution(1, "server", "Server", vi.fn(), status);
    const first = ObserverSocket.instances[0];
    first.receive({ type: "started" });
    first.receive({ type: "error", message: "connection interrupted" });
    first.onerror?.();
    first.onclose?.();
    expect(observer.getExecution(1)?.status).toBe("running");
    expect(status).not.toHaveBeenCalledWith("failed");
    observer.connectExecution(1, "server", "Server");
    const second = ObserverSocket.instances[1];
    observer.disconnectAll();
    expect(second.close).toHaveBeenCalledOnce();
    expect(second.onmessage).toBeNull();
    expect(observer.executions.value.size).toBe(0);
  });
});
