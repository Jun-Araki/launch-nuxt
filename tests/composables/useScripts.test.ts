import { effectScope, nextTick, ref } from "vue";
import { afterEach, expect, it, vi } from "vitest";
import { useScripts, isScriptServerReady } from "../../composables/useScripts";

afterEach(() => vi.unstubAllGlobals());

it("discards old team responses when the script library context changes", async () => {
  const user = ref({ id: "owner", current_team_id: "old-team" });
  let finishOld: ((value: unknown) => void) | undefined;
  const api = vi
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishOld = resolve;
        }),
    )
    .mockResolvedValueOnce({
      data: [
        {
          id: "new-script",
          name: "New team",
          user_id: "owner",
          team_id: "new-team",
        },
      ],
    });
  vi.stubGlobal("useAuth", () => ({ user }));
  vi.stubGlobal("$api", api);
  const scope = effectScope();
  const library = scope.run(useScripts)!;
  const oldRequest = library.fetchScripts();
  user.value.current_team_id = "new-team";
  await nextTick();
  await Promise.resolve();
  finishOld!({ data: [{ id: "old-script", name: "Old team" }] });
  await oldRequest;
  expect(library.scripts.value.map((script) => script.id)).toEqual([
    "new-script",
  ]);
  expect(library.isLoading.value).toBe(false);
  scope.stop();
});

it.each([
  [false, "running", "2026-11-30", false],
  [true, "provisioning", "2026-11-30", false],
  [true, "running", "", false],
  [true, "running", "2026-11-30", true],
] as const)(
  "only allows running scripts on a ready server (%s, %s, %s)",
  (connected, status, provisioned_at, ready) => {
    expect(isScriptServerReady({ connected, status, provisioned_at })).toBe(
      ready,
    );
  },
);
