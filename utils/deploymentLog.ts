import stripAnsi from "strip-ansi";

export type StepState =
  | "pending"
  | "running"
  | "completed"
  | "failed"
  | "cancelled";
export interface LogStep {
  id: string;
  name: string;
  state: StepState;
  lines: string[];
  started?: number;
  ended?: number;
}

export function deploymentState(status: string): StepState {
  if (["finished", "completed", "success"].includes(status)) return "completed";
  if (["failed", "timeout"].includes(status)) return "failed";
  if (["cancelled", "canceled"].includes(status)) return "cancelled";
  return status === "pending" ? "pending" : "running";
}

// Terminal status comes from the deployment record. Text printed by a hook
// (including the word "failed") is output, never a lifecycle event.
export function readDeploymentLog(
  raw: string,
  status: string,
  finishedAt?: string | null,
) {
  const steps: LogStep[] = [];
  const lines: string[] = [];
  let active: LogStep | undefined;
  let done = false;
  function add(name: string) {
    const step: LogStep = {
      id: String(steps.length),
      name,
      state: "pending",
      lines: [],
    };
    steps.push(step);
    return step;
  }
  const source = stripAnsi(raw).replace(/\r\n/g, "\n").split("\n");
  if (source.at(-1) === "") source.pop();
  for (const line of source) {
    const plan = /^::LAUNCH::deploy_plan::([a-z0-9_,]+)$/.exec(line);
    if (plan) {
      for (const name of plan[1].split(",")) add(name);
      continue;
    }
    const marker = /^::LAUNCH::deploy_step::([a-z0-9_]+)(?:::(\d+))?$/.exec(
      line,
    );
    if (marker) {
      const name = marker[1];
      const time = marker[2] ? Number(marker[2]) : undefined;
      if (active) {
        active.ended = time;
        active.state = "completed";
      }
      if (name === "done") {
        done = true;
        continue;
      }
      active =
        steps.find((step) => step.name === name && step.state === "pending") ??
        add(name);
      active.started = time;
      active.state = "running";
      continue;
    }
    if (line.startsWith("::LAUNCH::")) continue;
    lines.push(line);
    if (!active) {
      active = add("output");
      if (steps.length > 1) steps.unshift(steps.pop()!);
    }
    active.lines.push(line);
  }
  if (active && !done) {
    const state = deploymentState(status);
    active.state = state === "pending" ? "running" : state;
    if (
      finishedAt &&
      active.started !== undefined &&
      ["completed", "failed", "cancelled"].includes(state)
    ) {
      const end = Math.floor(Date.parse(finishedAt) / 1000);
      if (end >= active.started) active.ended = end;
    }
  }
  return { steps, lines };
}
