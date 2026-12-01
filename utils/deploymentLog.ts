import stripAnsi from "strip-ansi";

type DeploymentState =
  | "pending"
  | "running"
  | "completed"
  | "failed"
  | "cancelled";

export interface DeploymentLogLine {
  number: number;
  raw: string;
  text: string;
  heading: boolean;
}

export interface LogStep {
  id: string;
  title: string;
  lines: DeploymentLogLine[];
}

export function deploymentState(status: string): DeploymentState {
  if (["finished", "completed", "success"].includes(status)) return "completed";
  if (["failed", "timeout"].includes(status)) return "failed";
  if (["cancelled", "canceled"].includes(status)) return "cancelled";
  return status === "pending" || status === "queued" ? "pending" : "running";
}

export function readDeploymentLog(raw: string, status: string) {
  const lines: DeploymentLogLine[] = [];
  const preamble: DeploymentLogLine[] = [];
  const steps: LogStep[] = [];
  const state = deploymentState(status);
  let current: LogStep | undefined;

  const source = raw.split(/\r?\n/);
  const hasTrailingNewline = source.at(-1) === "";
  if (hasTrailingNewline) source.pop();

  for (const [index, original] of source.entries()) {
    const text = stripAnsi(original);
    if (text.startsWith("::LAUNCH::")) continue;

    // The last websocket chunk can end midway through a line. A heading is
    // only definitive after its newline, or when reading the finished log.
    const complete =
      index < source.length - 1 ||
      hasTrailingNewline ||
      (state !== "running" && state !== "pending");
    const title = complete
      ? /^\*\*[ \t](.*)[ \t]\*\*$/.exec(text.trim())?.[1].trim()
      : undefined;
    const line: DeploymentLogLine = {
      number: lines.length + 1,
      raw: original,
      text: title || text,
      heading: Boolean(title),
    };
    lines.push(line);

    if (title) {
      current = { id: String(line.number), title, lines: [] };
      steps.push(current);
    } else {
      (current?.lines ?? preamble).push(line);
    }
  }

  return {
    state,
    lines,
    preamble,
    steps,
    activeStepId: state === "running" ? current?.id : undefined,
  };
}
