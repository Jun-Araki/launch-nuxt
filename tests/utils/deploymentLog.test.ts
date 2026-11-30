import { describe, it, expect } from "vitest";
import { readDeploymentLog } from "~/utils/deploymentLog";
describe("deployment log steps", () => {
  it("groups one script, preserves blank output, and leaves unreached steps pending", () => {
    const raw =
      "::LAUNCH::deploy_plan::prepare_release,build_assets,activate_release\n::LAUNCH::deploy_step::prepare_release::100\nready\n::LAUNCH::deploy_step::build_assets::102\n$ npm run build\n\nBuild failed\n";
    const { steps, lines } = readDeploymentLog(raw, "failed");
    expect(steps.map((s) => s.state)).toEqual([
      "completed",
      "failed",
      "pending",
    ]);
    expect(steps[0].ended).toBe(102);
    expect(steps[1].lines).toEqual(["$ npm run build", "", "Build failed"]);
    expect(lines).toEqual(["ready", ...steps[1].lines]);
  });
  it("uses historical Docker markers without inventing timings", () => {
    const { steps } = readDeploymentLog(
      "::LAUNCH::deploy_step::building_image\n0 errors\n::LAUNCH::deploy_step::starting_container\n::LAUNCH::container_id::abc\nstarted\n::LAUNCH::deploy_step::done\n",
      "success",
    );
    expect(steps.map((s) => [s.name, s.state, s.started, s.lines])).toEqual([
      ["building_image", "completed", undefined, ["0 errors"]],
      ["starting_container", "completed", undefined, ["started"]],
    ]);
  });
  it("preserves legacy output and ignores words that look like status changes", () => {
    expect(
      readDeploymentLog("warning: last deploy failed\n", "running").steps[0],
    ).toMatchObject({
      name: "output",
      state: "running",
      lines: ["warning: last deploy failed"],
    });
    expect(readDeploymentLog("", "pending").steps).toEqual([]);
  });
});
