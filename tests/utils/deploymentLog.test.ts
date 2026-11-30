import { describe, expect, it } from "vitest";
import { readDeploymentLog } from "~/utils/deploymentLog";

describe("deployment log headings", () => {
  it("keeps the full transcript in order and groups repeated headings by occurrence", () => {
    const raw = [
      "Connecting",
      "",
      "** Install dependencies **",
      "::LAUNCH::deploy_step::install_dependencies",
      "Installing packages",
      "",
      "** Build assets **",
      "** Install dependencies **",
      "Installing packages in the second project",
      "",
    ].join("\r\n");
    const log = readDeploymentLog(raw, "running");
    expect(log.preamble.map((line) => line.text)).toEqual(["Connecting", ""]);
    expect(
      log.steps.map(({ id, title, lines }) => [
        id,
        title,
        lines.map((line) => line.number),
      ]),
    ).toEqual([
      ["3", "Install dependencies", [4, 5]],
      ["6", "Build assets", []],
      ["7", "Install dependencies", [8]],
    ]);
    expect(log.activeStepId).toBe("7");
    expect(log.lines[2]).toEqual({
      number: 3,
      text: "Install dependencies",
      raw: "** Install dependencies **",
      heading: true,
    });
    expect(log.lines.map((line) => line.raw)).toEqual(
      raw
        .trimEnd()
        .split("\r\n")
        .filter((line) => !line.startsWith("::LAUNCH::")),
    );
    expect(readDeploymentLog(raw, "failed").activeStepId).toBeUndefined();
  });

  it("leaves historical output ungrouped and hides machine metadata", () => {
    const raw =
      "::LAUNCH::deploy_plan::prepare_release,build_assets\n::LAUNCH::deploy_step::building_image\nwarning: build failed last week\n::LAUNCH::container_id::secret\n::LAUNCH::deploy_step::done\n";
    const log = readDeploymentLog(raw, "finished");
    expect(log.steps).toEqual([]);
    expect(log.lines).toEqual(log.preamble);
    expect(log.lines.map((line) => line.text)).toEqual([
      "warning: build failed last week",
    ]);
    expect(readDeploymentLog("", "pending").lines).toEqual([]);
  });

  it("only recognizes whole, nonempty heading lines, with ANSI styling ignored for display", () => {
    const raw = [
      "echo '** Build assets **'",
      "src/**/app.js",
      "**   **",
      "** Item ** and more",
      "  \x1b[1m**   MiXeD <text>   **\x1b[0m  ",
      "error in module",
    ].join("\n");
    const log = readDeploymentLog(raw, "deploying");
    expect(log.preamble).toHaveLength(4);
    expect(log.steps.map((step) => step.title)).toEqual(["MiXeD <text>"]);
    expect(log.lines[4].raw).toContain("\x1b[1m");
    expect(log.activeStepId).toBe("5");
  });

  it("waits for a complete marker in the live stream and accepts final archive lines without a newline", () => {
    const partial = "** Update repository **";
    expect(readDeploymentLog(partial, "running").steps).toEqual([]);
    expect(
      readDeploymentLog(partial + " more text\n", "running").steps,
    ).toEqual([]);
    expect(readDeploymentLog(partial + "\n", "running").steps).toHaveLength(1);
    expect(
      readDeploymentLog(partial + "\n", "queued").activeStepId,
    ).toBeUndefined();
    const archived = readDeploymentLog(partial, "success");
    expect(archived.steps[0].title).toBe("Update repository");
    expect(archived.activeStepId).toBeUndefined();
    expect(
      readDeploymentLog(partial + "\n", "pending").activeStepId,
    ).toBeUndefined();
  });
});
