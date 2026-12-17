import { flushPromises, shallowMount, type VueWrapper } from "@vue/test-utils";
import { computed, onMounted, ref, watch } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Advanced from "../../components/application/Advanced.vue";
import CreateApplicationSheet from "../../components/project/CreateApplicationSheet.vue";
import { createI18nStub } from "../helpers/i18n";

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  update: vi.fn(),
  getTraefikConfig: vi.fn(),
  registry: vi.fn(),
  sourceControls: vi.fn(),
  repositories: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
}));
vi.mock("~/services/dockerService", () => ({
  dockerService: {
    applications: {
      create: mocks.create,
      update: mocks.update,
      getTraefikConfig: mocks.getTraefikConfig,
    },
    registryCredentials: { list: mocks.registry },
  },
}));
vi.mock("~/services/sourceControlService", () => ({
  sourceControlService: {
    list: mocks.sourceControls,
    repositories: mocks.repositories,
  },
}));
vi.mock("vue-sonner", () => ({
  toast: {
    error: mocks.toastError,
    success: mocks.toastSuccess,
    info: vi.fn(),
  },
}));

const wrappers: VueWrapper[] = [];
const passthrough = { template: "<div><slot /></div>" };

beforeEach(() => {
  Object.values(mocks).forEach((mock) => mock.mockReset());
  mocks.create.mockResolvedValue({ data: {} });
  mocks.update.mockResolvedValue({ data: {} });
  mocks.getTraefikConfig.mockResolvedValue({ data: {} });
  mocks.registry.mockResolvedValue({ data: [] });
  mocks.sourceControls.mockResolvedValue({ data: [] });
  mocks.repositories.mockResolvedValue({ data: [] });
  for (const [key, value] of Object.entries({
    computed,
    onMounted,
    ref,
    watch,
    useI18n: createI18nStub,
    useState: () => ref({ id: "user", current_team_id: "team" }),
    useCookie: () => ref("team"),
    useCan: () => ({ canDelete: ref(true) }),
    useRoute: () => ({ query: {} }),
  }))
    vi.stubGlobal(key, value);
});
afterEach(() => {
  wrappers.splice(0).forEach((wrapper) => wrapper.unmount());
  vi.unstubAllGlobals();
});

interface CreateVM {
  sourceType: string;
  name: string;
  gitRepoFallback: string;
  gitBuildContext: string;
  handleSourceControlChange: (id: string) => void;
  submit: () => Promise<void>;
}
const openCreateSheet = async () => {
  const wrapper = shallowMount(CreateApplicationSheet, {
    props: { open: false, serverId: "server", projectId: "project" },
  });
  wrappers.push(wrapper);
  await wrapper.setProps({ open: true });
  await flushPromises();
  const vm = wrapper.vm as unknown as CreateVM;
  vm.sourceType = "git";
  await flushPromises();
  vm.name = "api";
  vm.handleSourceControlChange("");
  vm.gitRepoFallback = "https://github.com/acme/mono.git";
  return vm;
};

describe("build context in the create sheet", () => {
  it("sends the trimmed build context with the git source", async () => {
    const vm = await openCreateSheet();
    vm.gitBuildContext = "  apps/api  ";
    await vm.submit();
    expect(mocks.create.mock.calls[0]![2].git.build_context).toBe("apps/api");
  });

  it("leaves the build context out when the field is blank", async () => {
    const vm = await openCreateSheet();
    vm.gitBuildContext = "   ";
    await vm.submit();
    expect(mocks.create).toHaveBeenCalledOnce();
    expect(mocks.create.mock.calls[0]![2].git).not.toHaveProperty(
      "build_context",
    );
  });
});

interface AdvancedVM {
  buildContext: string;
  saveBuild: () => Promise<void>;
}
const application = (buildConfig: Record<string, unknown>) => ({
  id: "app",
  server_id: "server",
  project_id: "project",
  name: "api",
  source_type: "git",
  build_type: "dockerfile",
  build_location: "server",
  build_config: buildConfig,
});
const mountAdvanced = async (buildConfig: Record<string, unknown>) => {
  const wrapper = shallowMount(Advanced, {
    props: { application: application(buildConfig) } as never,
    global: {
      renderStubDefaultSlot: true,
      stubs: { Label: passthrough, Button: passthrough },
    },
  });
  wrappers.push(wrapper);
  await flushPromises();
  return { wrapper, vm: wrapper.vm as unknown as AdvancedVM };
};

describe("build context in the Advanced tab", () => {
  it("shows the stored build context and saves an edited one", async () => {
    const { vm } = await mountAdvanced({
      dockerfile_path: "docker/api.Dockerfile",
      build_context: "apps/api",
    });
    expect(vm.buildContext).toBe("apps/api");
    vm.buildContext = " apps/web ";
    await vm.saveBuild();
    expect(mocks.update).toHaveBeenCalledWith("server", "project", "app", {
      build_type: "dockerfile",
      dockerfile_path: "docker/api.Dockerfile",
      build_context: "apps/web",
    });
  });

  it("sends an empty build context so the API resets it to the repository root", async () => {
    const { vm } = await mountAdvanced({ build_context: "apps/api" });
    vm.buildContext = "";
    await vm.saveBuild();
    expect(mocks.update.mock.calls[0]![3].build_context).toBe("");
  });

  it("shows the API's message when the build context is rejected", async () => {
    mocks.update.mockRejectedValue({
      data: { message: "build_context must be a relative path" },
    });
    const { wrapper, vm } = await mountAdvanced({});
    vm.buildContext = "../outside";
    await vm.saveBuild();
    expect(mocks.toastError).toHaveBeenCalledWith(
      "build_context must be a relative path",
    );
    expect(wrapper.emitted("updated")).toBeUndefined();
  });
});
