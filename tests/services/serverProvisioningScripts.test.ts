import { afterEach, expect, it, vi } from "vitest";
import { serverService } from "../../services/serverService";

afterEach(() => vi.unstubAllGlobals());

it("passes the ordered saved and inline scripts through the server creation API", async () => {
  const post = vi.fn().mockResolvedValue({ data: {} });
  vi.stubGlobal("useApi", () => ({ post }));
  const provisioning_scripts = [
    { script_id: "library-script" },
    {
      name: "Configure",
      run_as: "local" as const,
      content: "echo configured\n",
    },
  ];
  await serverService.create({
    name: "New server",
    service_provider: "custom_server",
    provisioning_scripts,
  });
  expect(post).toHaveBeenCalledWith(
    "/servers",
    expect.objectContaining({ provisioning_scripts }),
  );
});
