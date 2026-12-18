import { flushPromises, shallowMount, type VueWrapper } from "@vue/test-utils";
import { computed, nextTick, onMounted, reactive, ref, watch } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Checkbox } from "../../components/ui/checkbox";
import CreateServerDialog from "../../components/server/CreateServerDialog.vue";
import CreateUpstream from "../../components/server/CreateUpstream.vue";
import DnsDomainPage from "../../pages/dns/[id]/index.vue";
import { getServerTypeRules } from "../../composables/useServerTypeRules";

// The shared Checkbox forwards to reka-ui's CheckboxRoot, which only knows
// modelValue / update:modelValue. These tests drive each screen through
// those names, so a binding on the old `checked` name fails them.

const mocks = vi.hoisted(() => ({
  getCreateOptions: vi.fn(),
  listProviders: vi.fn(),
  listSshKeys: vi.fn(),
  createServer: vi.fn(),
  checkDomain: vi.fn(),
  createUpstream: vi.fn(),
  api: vi.fn(),
}));

vi.mock("~/services/serverService", () => ({
  serverService: {
    getCreateOptions: mocks.getCreateOptions,
    create: mocks.createServer,
    loadBalancer: {
      checkDomain: mocks.checkDomain,
      upstreams: { create: mocks.createUpstream },
    },
  },
  serverProviderService: { list: mocks.listProviders },
  sshKeyService: { list: mocks.listSshKeys },
}));

vi.mock("vue-sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

const setupState = (wrapper: VueWrapper) =>
  (wrapper.vm.$ as unknown as { setupState: Record<string, any> }).setupState;

// Typed loosely: CheckboxRoot's props come from reka-ui types that the
// stubbed component does not carry through.
const checkboxes = (wrapper: VueWrapper) =>
  wrapper.findAllComponents(Checkbox) as unknown as VueWrapper<any>[];

const mountOptions = {
  global: {
    renderStubDefaultSlot: true,
    stubs: { Icon: true, NuxtLink: true },
    // Template-only auto-imports that the test build does not resolve.
    mocks: { getProviderIcon: () => "icon", getServerTypeIcon: () => "icon" },
  },
};

beforeEach(() => {
  for (const [name, value] of Object.entries({
    computed,
    nextTick,
    onMounted,
    reactive,
    ref,
    watch,
    getServerTypeRules,
    navigateTo: vi.fn(),
    definePageMeta: vi.fn(),
    useHead: vi.fn(),
    useRoute: () => reactive({ params: { id: "domain-1" } }),
    useState: (_key: string, init: () => unknown) => ref(init()),
    useI18n: () => ({ t: (key: string) => key, locale: ref("en") }),
    $api: mocks.api,
  })) {
    vi.stubGlobal(name, value);
  }
  mocks.getCreateOptions.mockResolvedValue({
    data: {
      phpVersions: {},
      databaseTypes: {},
      serverTypes: {},
      operatingSystems: {},
      plans: {},
      canCreateServer: true,
    },
  });
  mocks.listProviders.mockResolvedValue({ data: [] });
  mocks.listSshKeys.mockResolvedValue({
    data: [
      { id: "key-1", name: "Laptop" },
      { id: "key-2", name: "CI" },
    ],
  });
  mocks.createServer.mockResolvedValue({ data: { id: "s", status: "new" } });
  mocks.createUpstream.mockResolvedValue({ data: {} });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("create server SSH keys", () => {
  it("sends the SSH keys ticked in the form", async () => {
    const wrapper = shallowMount(CreateServerDialog, mountOptions);
    await flushPromises();
    const [laptop, ci] = checkboxes(wrapper);

    laptop!.vm.$emit("update:modelValue", true);
    ci!.vm.$emit("update:modelValue", true);
    await nextTick();
    expect(laptop!.props("modelValue")).toBe(true);
    ci!.vm.$emit("update:modelValue", false);
    await nextTick();
    expect(ci!.props("modelValue")).toBe(false);

    const setup = setupState(wrapper);
    setup.name = "web-1";
    await setup.onSubmit();

    expect(mocks.createServer).toHaveBeenCalledWith(
      expect.objectContaining({ ssh_keys: ["key-1"] }),
    );
    wrapper.unmount();
  });
});

describe("create upstream auto-add", () => {
  const fill = async (wrapper: VueWrapper, address: string) => {
    const setup = setupState(wrapper);
    setup.name = "pool";
    setup.address = address;
    await setup.checkDomain();
    await flushPromises();
  };

  it("sends auto-add when it is ticked for an address with sites", async () => {
    mocks.checkDomain.mockResolvedValue({
      data: { exists: true, sites: [] },
    });
    const wrapper = shallowMount(CreateUpstream, {
      ...mountOptions,
      props: { serverId: "server-1" },
    });
    await fill(wrapper, "app.example.com");

    const [autoAdd] = checkboxes(wrapper);
    expect(autoAdd!.props("modelValue")).toBe(false);
    autoAdd!.vm.$emit("update:modelValue", true);
    await nextTick();
    expect(autoAdd!.props("modelValue")).toBe(true);
    await setupState(wrapper).onSubmit();

    expect(mocks.createUpstream).toHaveBeenCalledWith(
      "server-1",
      expect.objectContaining({ auto_add_existing_sites: true }),
    );
    wrapper.unmount();
  });

  it("drops a ticked auto-add once the address has no sites", async () => {
    mocks.checkDomain.mockResolvedValueOnce({
      data: { exists: true, sites: [] },
    });
    const wrapper = shallowMount(CreateUpstream, {
      ...mountOptions,
      props: { serverId: "server-1" },
    });
    await fill(wrapper, "app.example.com");
    checkboxes(wrapper)[0]!.vm.$emit("update:modelValue", true);
    await nextTick();

    mocks.checkDomain.mockResolvedValueOnce({ data: { exists: false } });
    await fill(wrapper, "other.example.com");
    expect(checkboxes(wrapper)).toHaveLength(0);
    await setupState(wrapper).onSubmit();

    expect(mocks.createUpstream).toHaveBeenCalledWith(
      "server-1",
      expect.objectContaining({ auto_add_existing_sites: false }),
    );
    wrapper.unmount();
  });
});

describe("DNS record selection", () => {
  const records = [
    { id: "r1", type: "A", name: "www", value: "1.1.1.1", ttl: 300 },
    { id: "r2", type: "A", name: "api", value: "2.2.2.2", ttl: 300 },
  ];

  const mountPage = async () => {
    mocks.api.mockResolvedValue({
      data: {
        domain: { id: "domain-1", address: "example.com" },
        records,
        recordTypes: ["A"],
      },
    });
    const wrapper = shallowMount(DnsDomainPage, mountOptions);
    await flushPromises();
    return wrapper;
  };

  it("ticks a row and shows it as selected", async () => {
    const wrapper = await mountPage();
    const [, firstRow] = checkboxes(wrapper);

    firstRow!.vm.$emit("update:modelValue", true);
    await nextTick();

    expect(checkboxes(wrapper)[1]!.props("modelValue")).toBe(true);
    expect(checkboxes(wrapper)[0]!.props("modelValue")).toBe(false);
    wrapper.unmount();
  });

  it("judges select-all by the rows the search shows", async () => {
    const wrapper = await mountPage();
    const setup = setupState(wrapper);
    checkboxes(wrapper)[1]!.vm.$emit("update:modelValue", true);
    await nextTick();

    // Only "api" is on screen now; the selected "www" row is hidden.
    setup.searchQuery = "api";
    await nextTick();
    const [selectAll] = checkboxes(wrapper);
    expect(selectAll!.props("modelValue")).toBe(false);

    selectAll!.vm.$emit("update:modelValue", true);
    await nextTick();
    expect(checkboxes(wrapper)[0]!.props("modelValue")).toBe(true);
    expect([...setup.selectedRecords]).toEqual(["r1", "r2"]);

    checkboxes(wrapper)[0]!.vm.$emit("update:modelValue", false);
    await nextTick();
    expect([...setup.selectedRecords]).toEqual(["r1"]);
    wrapper.unmount();
  });
});
