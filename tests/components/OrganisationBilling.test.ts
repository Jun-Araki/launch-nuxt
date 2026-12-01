import { shallowMount, flushPromises } from "@vue/test-utils";
import { ref, computed, onMounted } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import BillingTab from "../../components/settings/BillingTab.vue";
import { createI18nStub } from "../helpers/i18n";
const api = vi.fn();
const user = ref({
  id: "owner",
  current_team_id: "studio",
  role: "owner",
  current_team: { name: "Studio" },
});
const canManage = ref(true);
vi.mock("vue-sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
const mountTab = () =>
  shallowMount(BillingTab, {
    global: {
      stubs: {
        Icon: true,
        SharedConfirmationDialog: true,
        BillingPricingModal: true,
        Button: { template: "<button><slot/></button>" },
        Badge: { template: "<span><slot/></span>" },
      },
    },
  });
const state = (wrapper: ReturnType<typeof mountTab>) =>
  (
    wrapper.vm.$ as unknown as {
      setupState: {
        handleCheckout: (plan: string) => Promise<void>;
        cancelSubscription: () => Promise<void>;
        resumeSubscription: () => Promise<void>;
        canManageBilling: boolean;
      };
    }
  ).setupState;
const billing = {
  data: {
    subscription_plans: [],
    subscriptions: [
      { id: "sub", plan: { name: "Pro", monthly_pricing: 1000 } },
    ],
    server_count: 1,
    receipts: [],
  },
};
describe("organisation billing context", () => {
  beforeEach(() => {
    user.value = {
      id: "owner",
      current_team_id: "studio",
      role: "owner",
      current_team: { name: "Studio" },
    };
    canManage.value = true;
    api.mockReset().mockResolvedValue(billing);
    vi.stubGlobal("ref", ref);
    vi.stubGlobal("computed", computed);
    vi.stubGlobal("onMounted", onMounted);
    vi.stubGlobal("useAuth", () => ({ user }));
    vi.stubGlobal("useCan", () => ({ canManageTeam: canManage }));
    vi.stubGlobal("useI18n", createI18nStub);
    vi.stubGlobal("$api", api);
  });
  afterEach(() => vi.unstubAllGlobals());
  it("identifies the current organisation and its plan", async () => {
    const w = mountTab();
    await flushPromises();
    expect(w.text()).toContain("Billing for Studio");
    expect(w.text()).toContain("Pro");
    w.unmount();
  });
  it.each(["admin", "editor", "member"])(
    "does not offer billing mutations to %s",
    async (role) => {
      user.value.role = role;
      const w = mountTab();
      await flushPromises();
      api.mockClear();
      expect(state(w).canManageBilling).toBe(false);
      await state(w).handleCheckout("plan");
      await state(w).cancelSubscription();
      await state(w).resumeSubscription();
      expect(api).not.toHaveBeenCalled();
      w.unmount();
    },
  );
  it("blocks a checkout after organisation switch", async () => {
    const w = mountTab();
    await flushPromises();
    user.value.current_team_id = "other";
    api.mockClear();
    await state(w).handleCheckout("plan");
    expect(api).not.toHaveBeenCalled();
    w.unmount();
  });
  it("ignores billing data arriving after the panel unmounts", async () => {
    let finish!: (data: unknown) => void;
    api.mockImplementationOnce(
      () =>
        new Promise((r) => {
          finish = r;
        }),
    );
    const w = mountTab();
    w.unmount();
    finish(billing);
    await flushPromises();
    expect(w.text()).not.toContain("Pro");
  });
});
