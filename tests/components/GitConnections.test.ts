import { flushPromises, shallowMount, type VueWrapper } from "@vue/test-utils";
import { defineComponent, reactive, ref } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import GitConnections from "../../components/settings/GitConnections.vue";
import { createI18nStub } from "../helpers/i18n";

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  start: vi.fn(),
  attempt: vi.fn(),
  candidates: vi.fn(),
  select: vi.fn(),
  disconnect: vi.fn(),
  confirm: vi.fn(),
}));
vi.mock("~/services/sourceControlService", () => ({
  sourceControlService: { list: mocks.list },
}));
vi.mock("~/services/githubConnectionService", () => ({
  githubConnectionService: mocks,
}));
vi.mock("vue-sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const user = ref({
  id: "user-A",
  current_team_id: "team-A",
  current_team: { name: "Private A" },
});
const team = ref("team-A");
const canManage = ref(true);
const route = reactive<{ query: Record<string, string> }>({ query: {} });
const wrappers: VueWrapper[] = [];
const repo = (id: string, selected = false) => ({
  github_repository_id: id,
  full_name: `org/repo-${id}`,
  name: `repo-${id}`,
  private: true,
  default_branch: "main",
  selected,
});
const attempt = (id = "attempt-A", teamId = "team-A") => ({
  data: {
    attempt_id: id,
    team_id: teamId,
    status: "authorized",
    connection_generation: 3,
    selection_version: 4,
    installations: [{ id: "shared-installation", account_login: "org" }],
  },
});
const deferred = <T>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((yes) => {
    resolve = yes;
  });
  return { promise, resolve };
};
const dialog = defineComponent({
  props: ["open"],
  template: '<div v-if="open"><slot /></div>',
});
const confirmation = defineComponent({
  setup(_, { expose }) {
    expose({ show: mocks.confirm });
  },
  template: "<div />",
});
const checkbox = defineComponent({
  props: ["modelValue", "disabled", "value"],
  emits: ["update:modelValue"],
  template:
    '<input type="checkbox" :value="value" :checked="modelValue === true" :disabled="disabled" @change="$emit(\'update:modelValue\', $event.target.checked)">',
});
const input = defineComponent({
  props: ["modelValue"],
  emits: ["update:modelValue"],
  template:
    '<input :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)">',
});
const select = defineComponent({
  name: "Select",
  props: ["modelValue", "disabled"],
  emits: ["update:modelValue"],
  template: "<div><slot /></div>",
});
const render = () => {
  const wrapper = shallowMount(GitConnections, {
    global: {
      renderStubDefaultSlot: true,
      stubs: {
        Icon: true,
        Button: { template: "<button><slot /></button>" },
        Alert: { template: '<div role="alert"><slot /></div>' },
        Checkbox: checkbox,
        Input: input,
        Select: select,
        Label: { template: "<label><slot /></label>" },
        DropdownMenuItem: {
          emits: ["select"],
          template: "<button @click=\"$emit('select')\"><slot /></button>",
        },
        Dialog: dialog,
        SharedConfirmationDialog: confirmation,
      },
    },
  });
  wrappers.push(wrapper);
  return wrapper;
};
const button = (wrapper: VueWrapper, text: string) => {
  const found = wrapper.findAll("button").find((item) => item.text() === text);
  if (!found) throw new Error(`No button: ${text}`);
  return found;
};
beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  user.value = {
    id: "user-A",
    current_team_id: "team-A",
    current_team: { name: "Private A" },
  };
  team.value = "team-A";
  canManage.value = true;
  route.query = {};
  mocks.list.mockResolvedValue({ data: [] });
  mocks.attempt.mockResolvedValue(attempt());
  mocks.candidates.mockResolvedValue({
    data: { repositories: [repo("1"), repo("2")] },
  });
  mocks.select.mockResolvedValue({ data: { id: "connection-A" } });
  mocks.confirm.mockResolvedValue({ ok: true });
  vi.stubGlobal("useState", () => user);
  vi.stubGlobal("useCookie", () => team);
  vi.stubGlobal("useI18n", createI18nStub);
  vi.stubGlobal("useCan", () => ({ canManageTeam: canManage }));
  vi.stubGlobal("useRoute", () => route);
  vi.stubGlobal("useRouter", () => ({
    replace: vi.fn(({ query }) => {
      route.query = query;
    }),
  }));
  vi.stubGlobal("navigateTo", vi.fn());
});
afterEach(() => {
  wrappers.splice(0).forEach((item) => item.unmount());
  vi.unstubAllGlobals();
});

describe("workspace GitHub selection", () => {
  it("starts a new connection with zero selected and saves only explicitly checked repository IDs", async () => {
    route.query = { github_attempt: "attempt-A" };
    const wrapper = render();
    await flushPromises();
    expect(wrapper.text()).toContain("Repositories for Private A");
    const choices = wrapper.findAll('input[type="checkbox"]');
    expect(choices).toHaveLength(2);
    expect(
      choices.every((item) => !(item.element as HTMLInputElement).checked),
    ).toBe(true);
    await choices[1]!.setValue(true);
    await button(wrapper, "Save repository selection").trigger("click");
    await flushPromises();
    expect(mocks.select).toHaveBeenCalledWith(
      "attempt-A",
      "shared-installation",
      ["2"],
      3,
      4,
      expect.any(AbortSignal),
      undefined,
    );
  });
  it("saves a new attempt against the reviewed disconnected connection without selecting extra repositories", async () => {
    route.query = { github_attempt: "attempt-A" };
    mocks.attempt.mockResolvedValue({
      data: {
        ...attempt().data,
        connection_generation: undefined,
        selection_version: undefined,
      },
    });
    mocks.list.mockResolvedValue({
      data: [
        {
          id: "disconnected-A",
          provider: "github",
          login: "org",
          repository_count: 0,
          status: "disconnected",
        },
      ],
    });
    mocks.candidates.mockResolvedValue({
      data: {
        source_control_id: "disconnected-A",
        connection_generation: 8,
        selection_version: 11,
        repositories: [repo("1"), repo("2")],
      },
    });
    const wrapper = render();
    await flushPromises();
    expect(wrapper.find('[data-testid="github-connection"]').exists()).toBe(
      false,
    );
    expect(
      wrapper
        .findAll('input[type="checkbox"]')
        .every((item) => !(item.element as HTMLInputElement).checked),
    ).toBe(true);
    await wrapper.get('input[value="2"]').setValue(true);
    await button(wrapper, "Save repository selection").trigger("click");
    await flushPromises();
    expect(mocks.select).toHaveBeenCalledWith(
      "attempt-A",
      "shared-installation",
      ["2"],
      8,
      11,
      expect.any(AbortSignal),
      "disconnected-A",
    );
  });
  it.each(["connection_generation", "selection_version"])(
    "cannot save an explicit connection review missing %s",
    async (missing) => {
      route.query = { github_attempt: "attempt-A" };
      mocks.candidates.mockResolvedValue({
        data: {
          source_control_id: "disconnected-A",
          connection_generation: 8,
          selection_version: 11,
          [missing]: undefined,
          repositories: [repo("1")],
        },
      });
      const wrapper = render();
      await flushPromises();
      expect(wrapper.get('[role="alert"]').text()).toContain(
        "Could not verify",
      );
      expect(
        button(wrapper, "Save repository selection").attributes("disabled"),
      ).toBeDefined();
      expect(mocks.select).not.toHaveBeenCalled();
    },
  );
  it("clears an existing connection snapshot when switching to an explicitly new installation", async () => {
    route.query = { github_attempt: "attempt-A" };
    mocks.attempt.mockResolvedValue({
      data: {
        ...attempt().data,
        source_control_id: "initial-A",
        installations: [
          { id: "existing-installation", account_login: "existing" },
          { id: "new-installation", account_login: "new" },
        ],
      },
    });
    mocks.candidates.mockResolvedValueOnce({
      data: {
        source_control_id: "initial-A",
        connection_generation: 8,
        selection_version: 11,
        repositories: [repo("1", true)],
      },
    });
    mocks.candidates.mockResolvedValueOnce({
      data: {
        source_control_id: null,
        connection_generation: 0,
        selection_version: 0,
        repositories: [repo("2")],
      },
    });
    const wrapper = render();
    await flushPromises();
    wrapper
      .findComponent(select)
      .vm.$emit("update:modelValue", "existing-installation");
    await flushPromises();
    wrapper
      .findComponent(select)
      .vm.$emit("update:modelValue", "new-installation");
    await flushPromises();
    expect(wrapper.find('input[value="1"]').exists()).toBe(false);
    expect(
      (wrapper.get('input[value="2"]').element as HTMLInputElement).checked,
    ).toBe(false);
    await wrapper.get('input[value="2"]').setValue(true);
    await button(wrapper, "Save repository selection").trigger("click");
    await flushPromises();
    expect(mocks.select).toHaveBeenCalledWith(
      "attempt-A",
      "new-installation",
      ["2"],
      0,
      0,
      expect.any(AbortSignal),
      null,
    );
  });
  it("clears prior choices and discards late results when changing GitHub installations", async () => {
    const old = deferred<{
      data: { repositories: ReturnType<typeof repo>[] };
    }>();
    route.query = { github_attempt: "attempt-A" };
    mocks.attempt.mockResolvedValue({
      data: {
        ...attempt().data,
        installations: [
          { id: "first-installation", account_login: "first" },
          { id: "second-installation", account_login: "second" },
        ],
      },
    });
    mocks.candidates.mockReturnValueOnce(old.promise);
    mocks.candidates.mockResolvedValueOnce({
      data: { repositories: [repo("B")] },
    });
    const wrapper = render();
    await flushPromises();
    wrapper
      .findComponent(select)
      .vm.$emit("update:modelValue", "first-installation");
    await flushPromises();
    const oldSignal = mocks.candidates.mock.calls[0]![2] as AbortSignal;
    expect(
      button(wrapper, "Save repository selection").attributes("disabled"),
    ).toBeDefined();
    wrapper
      .findComponent(select)
      .vm.$emit("update:modelValue", "second-installation");
    await flushPromises();
    expect(oldSignal.aborted).toBe(true);
    expect(
      (wrapper.get('input[value="B"]').element as HTMLInputElement).checked,
    ).toBe(false);
    await wrapper.get('input[value="B"]').setValue(true);
    old.resolve({ data: { repositories: [repo("A", true)] } });
    await flushPromises();
    expect(wrapper.text()).not.toContain("org/repo-A");
    await button(wrapper, "Save repository selection").trigger("click");
    await flushPromises();
    expect(mocks.select).toHaveBeenCalledWith(
      "attempt-A",
      "second-installation",
      ["B"],
      3,
      4,
      expect.any(AbortSignal),
      undefined,
    );
  });
  it.each([
    ["active", "Manage repositories"],
    ["reconnect_required", "Reconnect GitHub"],
  ])(
    "shows the local count and explicit consent for %s connections",
    async (status, action) => {
      mocks.list.mockResolvedValue({
        data: [
          {
            id: "local-A",
            provider: "github",
            login: "org",
            repository_count: 1,
            status,
          },
        ],
      });
      mocks.start.mockResolvedValue({
        data: {
          team_id: "team-A",
          url: "https://github.com/login/oauth/authorize?state=bound",
        },
      });
      const wrapper = render();
      await flushPromises();
      expect(wrapper.text()).toContain("1 repository selected");
      await button(wrapper, action!).trigger("click");
      expect(
        button(wrapper, "Continue to GitHub").attributes("disabled"),
      ).toBeDefined();
      await wrapper.get('input[type="checkbox"]').setValue(true);
      await button(wrapper, "Continue to GitHub").trigger("click");
      await flushPromises();
      expect(mocks.start).toHaveBeenCalledWith(
        "local-A",
        true,
        expect.any(AbortSignal),
      );
    },
  );
  it("preserves reviewed selections across reconnect and search without inheriting other installation repositories", async () => {
    route.query = { github_attempt: "attempt-A" };
    mocks.candidates.mockResolvedValue({
      data: {
        repositories: [repo("1", true), repo("2")],
        connection_generation: 7,
      },
    });
    const wrapper = render();
    await flushPromises();
    expect(
      (wrapper.get('input[value="1"]').element as HTMLInputElement).checked,
    ).toBe(true);
    await wrapper.get('input[type="search"]').setValue("repo-2");
    await button(wrapper, "Save repository selection").trigger("click");
    await flushPromises();
    expect(mocks.select).toHaveBeenCalledWith(
      "attempt-A",
      "shared-installation",
      ["1"],
      7,
      4,
      expect.any(AbortSignal),
      undefined,
    );
  });
  it("confirms concrete repository removal and allows an explicitly empty selection", async () => {
    route.query = { github_attempt: "attempt-A" };
    mocks.candidates.mockResolvedValue({
      data: { repositories: [repo("1", true)] },
    });
    const wrapper = render();
    await flushPromises();
    await wrapper.get('input[value="1"]').setValue(false);
    mocks.confirm.mockResolvedValueOnce({ ok: false });
    await button(wrapper, "Save repository selection").trigger("click");
    await flushPromises();
    expect(mocks.select).not.toHaveBeenCalled();
    expect(mocks.confirm).toHaveBeenCalledWith(
      expect.objectContaining({
        description: expect.stringContaining("org/repo-1"),
      }),
    );
    await button(wrapper, "Save repository selection").trigger("click");
    await flushPromises();
    expect(mocks.select).toHaveBeenCalledWith(
      "attempt-A",
      "shared-installation",
      [],
      3,
      4,
      expect.any(AbortSignal),
      undefined,
    );
  });
  it("discards late candidates when switching between separate logins on the same installation", async () => {
    const old = deferred<{
      data: { repositories: ReturnType<typeof repo>[] };
    }>();
    route.query = { github_attempt: "attempt-A" };
    mocks.candidates.mockReturnValueOnce(old.promise);
    const wrapper = render();
    await flushPromises();
    const oldSignal = mocks.candidates.mock.calls[0]![2] as AbortSignal;
    team.value = "team-B";
    user.value = {
      id: "user-B",
      current_team_id: "team-B",
      current_team: { name: "Private B" },
    };
    await flushPromises();
    expect(oldSignal.aborted).toBe(true);
    expect(wrapper.find('[data-testid="github-selection"]').exists()).toBe(
      false,
    );
    mocks.attempt.mockResolvedValue(attempt("attempt-B", "team-B"));
    mocks.candidates.mockResolvedValue({
      data: { repositories: [repo("B", true)] },
    });
    route.query = { github_attempt: "attempt-B" };
    await flushPromises();
    old.resolve({ data: { repositories: [repo("A", true)] } });
    await flushPromises();
    expect(wrapper.text()).toContain("org/repo-B");
    expect(wrapper.text()).not.toContain("org/repo-A");
    await button(wrapper, "Save repository selection").trigger("click");
    await flushPromises();
    expect(mocks.select).toHaveBeenCalledWith(
      "attempt-B",
      "shared-installation",
      ["B"],
      3,
      4,
      expect.any(AbortSignal),
      undefined,
    );
  });
  it("requires confirmation of the named destination before starting authorization", async () => {
    mocks.start.mockResolvedValue({
      data: {
        team_id: "team-A",
        url: "https://github.com/login/oauth/authorize?state=bound",
      },
    });
    const wrapper = render();
    await flushPromises();
    await button(wrapper, "Connect GitHub").trigger("click");
    expect(wrapper.text()).toContain("including members invited later");
    expect(
      button(wrapper, "Continue to GitHub").attributes("disabled"),
    ).toBeDefined();
    expect(mocks.start).not.toHaveBeenCalled();
    await wrapper.get('input[type="checkbox"]').setValue(true);
    await button(wrapper, "Continue to GitHub").trigger("click");
    await flushPromises();
    expect(mocks.start).toHaveBeenCalledWith(
      undefined,
      true,
      expect.any(AbortSignal),
    );
  });
  it("shows callback failures and hides selection mutation from non-managers", async () => {
    route.query = {
      github_error: "access_denied",
      github_attempt: "attempt-A",
    };
    canManage.value = false;
    const wrapper = render();
    await flushPromises();
    expect(wrapper.get('[role="alert"]').text()).toContain("cancelled");
    expect(mocks.attempt).not.toHaveBeenCalled();
    expect(wrapper.findAll("button")).toHaveLength(0);
  });
  it("disconnects only the local connection after confirmation", async () => {
    mocks.list.mockResolvedValue({
      data: [
        {
          id: "local-A",
          provider: "github",
          login: "org",
          repository_count: 1,
          status: "active",
        },
      ],
    });
    mocks.disconnect.mockResolvedValue({});
    const wrapper = render();
    await flushPromises();
    await button(wrapper, "Disconnect").trigger("click");
    await flushPromises();
    expect(mocks.disconnect).toHaveBeenCalledWith(
      "local-A",
      expect.any(AbortSignal),
    );
    expect(mocks.confirm).toHaveBeenCalledWith(
      expect.objectContaining({
        description: expect.stringContaining(
          "Other workspaces retain their selections",
        ),
      }),
    );
  });
  it.each([false, true])(
    "removes a disconnected account card after refresh while preserving cleanup notices (%s)",
    async (cleanupPending) => {
      const connection = {
        id: "local-A",
        provider: "github",
        login: "org",
        repository_count: 1,
        status: "active",
      };
      mocks.list.mockResolvedValueOnce({ data: [connection] });
      mocks.list.mockResolvedValue({
        data: [
          {
            ...connection,
            status: "disconnected",
            repository_count: 0,
            cleanup_pending: cleanupPending,
          },
        ],
      });
      mocks.disconnect.mockResolvedValue({});
      const wrapper = render();
      await flushPromises();
      expect(wrapper.findAll('[data-testid="github-connection"]')).toHaveLength(
        1,
      );
      await button(wrapper, "Disconnect").trigger("click");
      await flushPromises();
      expect(wrapper.findAll('[data-testid="github-connection"]')).toHaveLength(
        0,
      );
      expect(wrapper.text()).toContain(
        "No GitHub connections in this workspace.",
      );
      expect(
        button(wrapper, "Connect GitHub").attributes("disabled"),
      ).toBeUndefined();
      expect(wrapper.text()).not.toContain("Reconnect GitHub");
      if (cleanupPending) {
        expect(wrapper.get('[role="alert"]').text()).toContain(
          "GitHub cleanup pending",
        );
        expect(wrapper.get('[role="alert"]').text()).toContain("org");
        expect(wrapper.get('[role="alert"]').text()).toContain(
          "disconnected from this workspace",
        );
      } else {
        expect(wrapper.find('[role="alert"]').exists()).toBe(false);
        expect(wrapper.text()).not.toContain("org");
      }
    },
  );
  it("reviews inaccessible saved repositories and affected workloads without submitting inaccessible IDs", async () => {
    route.query = { github_attempt: "attempt-A" };
    mocks.candidates.mockResolvedValue({
      data: {
        repositories: [
          repo("1", true),
          {
            ...repo("removed", true),
            unavailable: true,
            affected_workloads: [
              { kind: "site", id: "site-1", name: "Production site" },
            ],
          },
        ],
      },
    });
    const wrapper = render();
    await flushPromises();
    const inaccessible = wrapper.get('input[value="removed"]');
    expect(inaccessible.attributes("disabled")).toBeDefined();
    expect((inaccessible.element as HTMLInputElement).checked).toBe(false);
    expect(wrapper.text()).toContain("Unavailable on GitHub");
    await button(wrapper, "Save repository selection").trigger("click");
    await flushPromises();
    expect(mocks.confirm).toHaveBeenCalledWith(
      expect.objectContaining({
        description: expect.stringContaining("Production site"),
      }),
    );
    expect(mocks.select).toHaveBeenCalledWith(
      "attempt-A",
      "shared-installation",
      ["1"],
      3,
      4,
      expect.any(AbortSignal),
      undefined,
    );
  });

  it("cannot save a failed candidate load and can retry the same installation", async () => {
    route.query = { github_attempt: "attempt-A" };
    mocks.candidates.mockRejectedValue(new Error("unavailable"));
    const wrapper = render();
    await flushPromises();
    expect(wrapper.get('[role="alert"]').text()).toContain("Could not verify");
    expect(wrapper.get('[role="alert"]').text()).toContain(
      "Your saved selection has not changed",
    );
    expect(wrapper.text()).not.toContain("0 repositories selected");
    expect(
      button(wrapper, "Save repository selection").attributes("disabled"),
    ).toBeDefined();
    expect(mocks.select).not.toHaveBeenCalled();
    mocks.candidates.mockResolvedValue({ data: { repositories: [repo("1")] } });
    await button(wrapper, "Retry loading repositories").trigger("click");
    await flushPromises();
    expect(mocks.candidates).toHaveBeenCalledTimes(2);
    expect(wrapper.text()).not.toContain("Could not verify");
    expect(
      button(wrapper, "Save repository selection").attributes("disabled"),
    ).toBeUndefined();
    expect(
      (wrapper.get('input[value="1"]').element as HTMLInputElement).checked,
    ).toBe(false);
  });

  it("loads the original organization on reconnect even when multiple installations are returned", async () => {
    route.query = { github_attempt: "attempt-A" };
    mocks.attempt.mockResolvedValue({
      data: {
        ...attempt().data,
        source_control_id: "organization-connection",
        target_installation_id: "organization-installation",
        installations: [
          { id: "personal-installation", account_login: "personal" },
          { id: "organization-installation", account_login: "organization" },
        ],
      },
    });
    mocks.candidates.mockResolvedValue({
      data: { repositories: [repo("1", true)] },
    });
    const wrapper = render();
    await flushPromises();
    expect(mocks.candidates).toHaveBeenCalledWith(
      "attempt-A",
      "organization-installation",
      expect.any(AbortSignal),
      1,
    );
    const select = wrapper.findComponent({ name: "Select" });
    expect(select.props("disabled")).toBe(true);
    select.vm.$emit("update:modelValue", "personal-installation");
    await flushPromises();
    expect(mocks.candidates).toHaveBeenCalledTimes(1);
    expect(wrapper.get('[data-testid="github-selection-changes"]').text()).toBe(
      "1 kept · 0 added · 0 removed when saved",
    );
  });

  it("keeps an unavailable original installation separate from other accounts", async () => {
    route.query = { github_attempt: "attempt-A" };
    mocks.attempt.mockResolvedValue({
      data: {
        ...attempt().data,
        target_installation_id: "unavailable-organization",
        installation_unavailable: true,
        installations: [],
      },
    });
    const wrapper = render();
    await flushPromises();
    expect(wrapper.text()).toContain("original account or organization");
    expect(wrapper.text()).toContain(
      "Your saved repository selection has not changed",
    );
    expect(wrapper.text()).not.toContain("0 repositories selected");
    expect(mocks.candidates).not.toHaveBeenCalled();
    expect(
      button(wrapper, "Save repository selection").attributes("disabled"),
    ).toBeDefined();
  });

  it("does not disconnect A after its confirmation is accepted in account B", async () => {
    const confirmation = deferred<{ ok: boolean }>();
    mocks.confirm.mockReturnValue(confirmation.promise);
    mocks.list.mockResolvedValue({
      data: [
        {
          id: "local-A",
          provider: "github",
          login: "org",
          repository_count: 1,
          status: "active",
        },
      ],
    });
    const wrapper = render();
    await flushPromises();
    await button(wrapper, "Disconnect").trigger("click");
    team.value = "team-B";
    user.value = {
      id: "user-B",
      current_team_id: "team-B",
      current_team: { name: "Private B" },
    };
    confirmation.resolve({ ok: true });
    await flushPromises();
    expect(mocks.disconnect).not.toHaveBeenCalled();
  });

  it("does not submit A's repository removal after switching to B during confirmation", async () => {
    route.query = { github_attempt: "attempt-A" };
    const confirmation = deferred<{ ok: boolean }>();
    mocks.confirm.mockReturnValue(confirmation.promise);
    mocks.candidates.mockResolvedValue({
      data: { repositories: [repo("A", true)] },
    });
    const wrapper = render();
    await flushPromises();
    await wrapper.get('input[value="A"]').setValue(false);
    await button(wrapper, "Save repository selection").trigger("click");
    team.value = "team-B";
    user.value = {
      id: "user-B",
      current_team_id: "team-B",
      current_team: { name: "Private B" },
    };
    confirmation.resolve({ ok: true });
    await flushPromises();
    expect(mocks.select).not.toHaveBeenCalled();
    expect(wrapper.find('[data-testid="github-selection"]').exists()).toBe(
      false,
    );
  });

  it("does not save an earlier attempt using a replacement attempt's repository choices", async () => {
    route.query = { github_attempt: "attempt-A" };
    const confirmation = deferred<{ ok: boolean }>();
    mocks.confirm.mockReturnValue(confirmation.promise);
    mocks.candidates.mockResolvedValue({
      data: { repositories: [repo("1", true)] },
    });
    const wrapper = render();
    await flushPromises();
    await wrapper.get('input[value="1"]').setValue(false);
    await button(wrapper, "Save repository selection").trigger("click");
    mocks.attempt.mockResolvedValue(attempt("replacement-attempt"));
    mocks.candidates.mockResolvedValue({
      data: { repositories: [repo("2", true)] },
    });
    route.query = { github_attempt: "replacement-attempt" };
    await flushPromises();
    confirmation.resolve({ ok: true });
    await flushPromises();
    expect(mocks.select).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain("org/repo-2");
  });
});


describe("progressive repository loading", () => {
  const page = (number: number, repositories: ReturnType<typeof repo>[], next = 0) => ({
    data: {
      repositories,
      source_control_id: "connection-A",
      connection_generation: 3,
      selection_version: 4,
      page: number,
      next_page: next,
    },
  });

  it("shows verified rows immediately and preserves edits and search as later pages arrive", async () => {
    route.query = { github_attempt: "attempt-A" };
    const second = deferred<ReturnType<typeof page>>();
    mocks.candidates.mockResolvedValueOnce(page(1, [repo("1", true), repo("2")], 2));
    mocks.candidates.mockReturnValueOnce(second.promise);
    const wrapper = render();
    await flushPromises();
    expect(wrapper.text()).toContain("org/repo-1");
    expect(wrapper.text()).toContain("Loading more repositories");
    expect(button(wrapper, "Save repository selection").attributes("disabled")).toBeDefined();
    expect(wrapper.get('input[value="1"]').attributes("disabled")).toBeUndefined();
    await wrapper.get('input[value="1"]').setValue(false);
    await wrapper.get('input[value="2"]').setValue(true);
    await wrapper.get('input[type="search"]').setValue("repo-3");
    expect(wrapper.text()).not.toContain("No eligible repositories");
    second.resolve(page(2, [repo("1", true), repo("3", true)]));
    await flushPromises();
    expect(wrapper.text()).toContain("org/repo-3");
    expect(wrapper.text()).not.toContain("Loading more repositories");
    await wrapper.get('input[type="search"]').setValue("");
    expect(wrapper.findAll('input[type="checkbox"]')).toHaveLength(3);
    expect((wrapper.get('input[value="1"]').element as HTMLInputElement).checked).toBe(false);
    await button(wrapper, "Save repository selection").trigger("click");
    await flushPromises();
    expect(mocks.select).toHaveBeenCalledWith("attempt-A", "shared-installation", ["2", "3"], 3, 4, expect.any(AbortSignal), "connection-A");
    expect(mocks.confirm).toHaveBeenCalledWith(expect.objectContaining({ description: expect.stringContaining("org/repo-1") }));
  });

  it("marks missing saved repositories unavailable only after the last page and retains their removal impact", async () => {
    route.query = { github_attempt: "attempt-A" };
    const second = deferred<ReturnType<typeof page>>();
    mocks.candidates.mockResolvedValueOnce({ data: {
      ...page(1, [repo("1")], 2).data,
      selected_repositories: [repo("2", true), { ...repo("missing", true), affected_workloads: [{ kind: "site", name: "Existing site" }] }],
    }});
    mocks.candidates.mockReturnValueOnce(second.promise);
    const wrapper = render();
    await flushPromises();
    expect(wrapper.text()).toContain("Already selected");
    expect(wrapper.text()).toContain("org/repo-missing");
    expect(wrapper.text()).toContain("Checking access");
    expect(wrapper.text()).not.toContain("Unavailable on GitHub");
    for (const id of ["2", "missing"]) {
      const pending = wrapper.get(`input[value="${id}"]`);
      expect((pending.element as HTMLInputElement).checked).toBe(true);
      expect(pending.attributes("disabled")).toBeDefined();
    }
    expect(button(wrapper, "Save repository selection").attributes("disabled")).toBeDefined();
    expect(mocks.select).not.toHaveBeenCalled();
    second.resolve(page(2, [repo("2", true)]));
    await flushPromises();
    expect((wrapper.get('input[value="2"]').element as HTMLInputElement).checked).toBe(true);
    expect(wrapper.get('input[value="2"]').attributes("disabled")).toBeUndefined();
    expect(wrapper.get('input[value="missing"]').attributes("disabled")).toBeDefined();
    expect((wrapper.get('input[value="missing"]').element as HTMLInputElement).checked).toBe(false);
    expect(wrapper.text()).not.toContain("Checking access");
    expect(wrapper.text()).toContain("1 kept · 0 added · 1 removed when saved");
    await button(wrapper, "Save repository selection").trigger("click");
    await flushPromises();
    expect(mocks.confirm).toHaveBeenCalledWith(expect.objectContaining({ description: expect.stringContaining("Existing site") }));
    expect(mocks.select).toHaveBeenCalledWith("attempt-A", "shared-installation", ["2"], 3, 4, expect.any(AbortSignal), "connection-A");
  });

  it("keeps loaded rows and edits on failure and retries only the failed page", async () => {
    route.query = { github_attempt: "attempt-A" };
    mocks.candidates.mockResolvedValueOnce(page(1, [repo("1")], 2));
    mocks.candidates.mockRejectedValueOnce(new Error("temporary failure"));
    const wrapper = render();
    await flushPromises();
    await wrapper.get('input[value="1"]').setValue(true);
    expect(wrapper.text()).toContain("Could not verify");
    expect(button(wrapper, "Save repository selection").attributes("disabled")).toBeDefined();
    mocks.candidates.mockResolvedValueOnce(page(2, [repo("2")]));
    await button(wrapper, "Retry loading repositories").trigger("click");
    await flushPromises();
    expect(mocks.candidates.mock.calls.map((call) => call[3])).toEqual([1, 2, 2]);
    expect((wrapper.get('input[value="1"]').element as HTMLInputElement).checked).toBe(true);
    expect(wrapper.text()).not.toContain("Could not verify");
    await button(wrapper, "Save repository selection").trigger("click");
    await flushPromises();
    expect(mocks.select.mock.calls[0]?.[2]).toEqual(["1"]);
  });

  it("drops a pending later page when the login changes", async () => {
    route.query = { github_attempt: "attempt-A" };
    const second = deferred<ReturnType<typeof page>>();
    mocks.candidates.mockResolvedValueOnce(page(1, [repo("A")], 2));
    mocks.candidates.mockReturnValueOnce(second.promise);
    const wrapper = render();
    await flushPromises();
    const signal = mocks.candidates.mock.calls[1]![2] as AbortSignal;
    team.value = "team-B";
    user.value = { id: "user-B", current_team_id: "team-B", current_team: { name: "Private B" } };
    await flushPromises();
    expect(signal.aborted).toBe(true);
    mocks.attempt.mockResolvedValue(attempt("attempt-B", "team-B"));
    mocks.candidates.mockResolvedValue(page(1, [repo("B")]));
    route.query = { github_attempt: "attempt-B" };
    await flushPromises();
    second.resolve(page(2, [repo("secret-A")]));
    await flushPromises();
    expect(wrapper.text()).toContain("org/repo-B");
    expect(wrapper.text()).not.toContain("org/repo-A");
    expect(wrapper.text()).not.toContain("secret-A");
  });

  it("blocks a changed review across pages and restarts from page one", async () => {
    route.query = { github_attempt: "attempt-A" };
    mocks.candidates.mockResolvedValueOnce(page(1, [repo("1")], 2));
    mocks.candidates.mockResolvedValueOnce({ data: { ...page(2, [repo("2")]).data, selection_version: 5 } });
    const wrapper = render();
    await flushPromises();
    expect(wrapper.text()).toContain("Could not verify");
    expect(wrapper.text()).not.toContain("org/repo-2");
    expect(button(wrapper, "Save repository selection").attributes("disabled")).toBeDefined();
    mocks.candidates.mockResolvedValueOnce(page(1, [repo("fresh")]));
    await button(wrapper, "Retry loading repositories").trigger("click");
    await flushPromises();
    expect(mocks.candidates.mock.calls.map((call) => call[3])).toEqual([1, 2, 1]);
    expect(wrapper.text()).not.toContain("org/repo-1");
    expect(wrapper.text()).toContain("org/repo-fresh");
  });

  it.each([1, 3, -1, 1.5, 10001])("rejects invalid continuation page %s", async (next) => {
    route.query = { github_attempt: "attempt-A" };
    mocks.candidates.mockResolvedValueOnce(page(1, [repo("1")], next));
    const wrapper = render();
    await flushPromises();
    expect(wrapper.text()).toContain("Could not verify");
    expect(mocks.candidates).toHaveBeenCalledTimes(1);
    expect(button(wrapper, "Save repository selection").attributes("disabled")).toBeDefined();
    expect(mocks.select).not.toHaveBeenCalled();
  });
});


describe("repository access failures", () => {
  it("preserves choices and explains a restriction discovered while saving", async () => {
    route.query = { github_attempt: "attempt-A" };
    mocks.select.mockRejectedValue({ data: { code: "git.github_access_restricted" } });
    const wrapper = render();
    await flushPromises();
    await wrapper.get('input[value="1"]').setValue(true);
    await button(wrapper, "Save repository selection").trigger("click");
    await flushPromises();
    expect(wrapper.get('[role="alert"]').text()).toContain("GitHub has restricted access");
    expect((wrapper.get('input[value="1"]').element as HTMLInputElement).checked).toBe(true);
    expect(wrapper.find('[data-testid="github-selection"]').exists()).toBe(true);
  });

  it("explains a GitHub restriction without treating it as an outage or expired login", async () => {
    route.query = { github_attempt: "attempt-A" };
    mocks.candidates.mockRejectedValue({ data: { code: "git.github_access_restricted" } });
    const wrapper = render();
    await flushPromises();
    const alert = wrapper.get('[role="alert"]').text();
    expect(alert).toContain("GitHub has restricted access");
    expect(alert).toContain("saved repository selection has not changed");
    expect(alert).not.toContain("temporarily unavailable");
    expect(alert).not.toContain("Reconnect");
    expect(button(wrapper, "Save repository selection").attributes("disabled")).toBeDefined();
    expect(mocks.select).not.toHaveBeenCalled();
  });

  it("offers retry for a temporary GitHub failure without asking to reconnect", async () => {
    route.query = { github_attempt: "attempt-A" };
    mocks.candidates.mockRejectedValue({ data: { code: "git.github_unavailable" } });
    const wrapper = render();
    await flushPromises();
    expect(wrapper.get('[role="alert"]').text()).toContain("GitHub is temporarily unavailable");
    expect(button(wrapper, "Retry loading repositories").exists()).toBe(true);
    expect(wrapper.get('[role="alert"]').text()).not.toContain("Reconnect");
    expect(mocks.select).not.toHaveBeenCalled();
  });

  it("offers a targeted reconnect only for confirmed invalid GitHub authorization", async () => {
    route.query = { github_attempt: "attempt-A" };
    mocks.attempt.mockResolvedValue({ data: { ...attempt().data, source_control_id: "connection-A" } });
    mocks.candidates.mockRejectedValue({ data: { code: "git.github_reauthorization_required" } });
    mocks.start.mockResolvedValue({ data: { team_id: "team-A", url: "https://github.com/login/oauth/authorize?state=bound" } });
    const wrapper = render();
    await flushPromises();
    expect(wrapper.get('[role="alert"]').text()).toContain("authorization is no longer valid");
    expect(button(wrapper, "Save repository selection").attributes("disabled")).toBeDefined();
    await button(wrapper, "Reconnect GitHub").trigger("click");
    await wrapper.get('input[type="checkbox"]').setValue(true);
    await button(wrapper, "Continue to GitHub").trigger("click");
    await flushPromises();
    expect(mocks.start).toHaveBeenCalledWith("connection-A", true, expect.any(AbortSignal));
    expect(mocks.select).not.toHaveBeenCalled();
  });
});


describe("existing repository selection clarity", () => {
  const connection = (
    id: string,
    login: string,
    installationId: string,
    count: number,
    status = "active",
  ) => ({
    id,
    provider: "github",
    login,
    installation_id: installationId,
    repository_count: count,
    status,
  });
  const reviewed = (repositories: ReturnType<typeof repo>[]) => ({
    data: {
      repositories,
      selected_repositories: repositories.filter((item) => item.selected),
      source_control_id: "connection-A",
      connection_generation: 3,
      selection_version: 4,
      page: 1,
      next_page: 0,
    },
  });

  it.each([false, true])(
    "keeps saved choices visible while searching and adding through a targeted attempt=%s",
    async (targeted) => {
      route.query = { github_attempt: "attempt-A" };
      mocks.attempt.mockResolvedValue({
        data: {
          ...attempt().data,
          ...(targeted
            ? {
                source_control_id: "connection-A",
                target_installation_id: "shared-installation",
              }
            : {}),
        },
      });
      mocks.list.mockResolvedValue({
        data: [
          connection("connection-A", "reviewed-owner", "shared-installation", 2),
          connection("other", "retained-owner", "other-installation", 4),
          connection("disconnected", "disconnected-owner", "old-installation", 0, "disconnected"),
        ],
      });
      mocks.candidates.mockResolvedValue(reviewed([repo("1", true), repo("2", true), repo("3")]));
      const wrapper = render();
      await flushPromises();
      expect(wrapper.text()).toContain("Already selected");
      expect(wrapper.text()).toContain("Add repositories");
      expect(wrapper.text()).toContain("2 kept · 0 added · 0 removed when saved");
      const savedGroup = wrapper.get('[data-testid="github-saved-repositories"]');
      const availableGroup = wrapper.get('[data-testid="github-available-repositories"]');
      expect(savedGroup.findAll('input[type="checkbox"]')).toHaveLength(2);
      expect(availableGroup.findAll('input[type="checkbox"]')).toHaveLength(1);
      const unchanged = wrapper.get('[data-testid="github-unchanged-connections"]');
      expect(unchanged.text()).toContain("Other connections stay unchanged");
      expect(unchanged.text()).toContain("retained-owner");
      expect(unchanged.text()).not.toContain("reviewed-owner");
      expect(unchanged.text()).not.toContain("disconnected-owner");
      expect(unchanged.findAll("button")).toHaveLength(0);

      await wrapper.get('input[type="search"]').setValue("repo-3");
      for (const id of ["1", "2"]) {
        expect((wrapper.get(`input[value="${id}"]`).element as HTMLInputElement).checked).toBe(true);
      }
      await wrapper.get('input[value="3"]').setValue(true);
      expect(wrapper.text()).toContain("Adding");
      expect(wrapper.text()).toContain("2 kept · 1 added · 0 removed when saved");
      await button(wrapper, "Save repository selection").trigger("click");
      await flushPromises();
      expect(mocks.confirm).not.toHaveBeenCalled();
      expect(mocks.select).toHaveBeenCalledWith(
        "attempt-A", "shared-installation", ["1", "2", "3"], 3, 4,
        expect.any(AbortSignal), "connection-A",
      );
    },
  );

  it("previews deliberate and unavailable removals without granting unavailable repositories", async () => {
    route.query = { github_attempt: "attempt-A" };
    const inaccessible = {
      ...repo("2", true),
      unavailable: true,
      affected_workloads: [{ kind: "site", id: "site-2", name: "Existing site" }],
    };
    mocks.candidates.mockResolvedValue(reviewed([repo("1", true), inaccessible, repo("3")]));
    const wrapper = render();
    await flushPromises();
    expect(wrapper.text()).toContain("Unavailable");
    expect(wrapper.get('input[value="2"]').attributes("disabled")).toBeDefined();
    expect((wrapper.get('input[value="2"]').element as HTMLInputElement).checked).toBe(false);
    expect(wrapper.text()).toContain("1 kept · 0 added · 1 removed when saved");

    await wrapper.get('input[value="1"]').setValue(false);
    await wrapper.get('input[value="3"]').setValue(true);
    expect(wrapper.text()).toContain("Removing");
    expect(wrapper.text()).toContain("0 kept · 1 added · 2 removed when saved");
    mocks.confirm.mockResolvedValueOnce({ ok: false });
    await button(wrapper, "Save repository selection").trigger("click");
    await flushPromises();
    expect(mocks.select).not.toHaveBeenCalled();
    expect(mocks.confirm).toHaveBeenLastCalledWith(expect.objectContaining({
      description: expect.stringContaining("org/repo-1"),
    }));
    expect(mocks.confirm.mock.calls[0]![0].description).toContain("org/repo-2");
    expect(mocks.confirm.mock.calls[0]![0].description).toContain("Existing site");
    expect(wrapper.text()).toContain("0 kept · 1 added · 2 removed when saved");

    await wrapper.get('input[value="1"]').setValue(true);
    expect(wrapper.text()).toContain("1 kept · 1 added · 1 removed when saved");
    await button(wrapper, "Save repository selection").trigger("click");
    await flushPromises();
    expect(mocks.select).toHaveBeenCalledWith(
      "attempt-A", "shared-installation", expect.arrayContaining(["1", "3"]),
      3, 4, expect.any(AbortSignal), "connection-A",
    );
    expect(mocks.select.mock.calls[0]![2]).toHaveLength(2);
    expect(mocks.select.mock.calls[0]![2]).not.toContain("2");
  });

  it("shows retained connections and scopes an empty new installation to that connection only", async () => {
    route.query = { github_attempt: "attempt-A" };
    mocks.attempt.mockResolvedValue({
      data: {
        ...attempt().data,
        installations: [
          { id: "existing-installation", account_login: "retained-owner" },
          { id: "new-installation", account_login: "new-owner" },
        ],
      },
    });
    mocks.list.mockResolvedValue({
      data: [
        connection("existing", "retained-owner", "existing-installation", 2),
        connection("disconnected", "disconnected-owner", "old-installation", 0, "disconnected"),
      ],
    });
    mocks.candidates.mockResolvedValue({
      data: {
        repositories: [repo("new")],
        selected_repositories: [],
        source_control_id: null,
        connection_generation: 0,
        selection_version: 0,
        page: 1,
        next_page: 0,
      },
    });
    const wrapper = render();
    await flushPromises();
    wrapper.findComponent(select).vm.$emit("update:modelValue", "new-installation");
    await flushPromises();
    const unchanged = wrapper.get('[data-testid="github-unchanged-connections"]');
    expect(unchanged.text()).toContain("retained-owner");
    expect(unchanged.text()).toContain("2 repositories selected");
    expect(unchanged.text()).not.toContain("disconnected-owner");
    expect(wrapper.text()).toContain("This GitHub connection will have no repository access after saving. Other connections stay unchanged.");
    expect(wrapper.text()).not.toContain("This workspace will have no repository access");
    expect((wrapper.get('input[value="new"]').element as HTMLInputElement).checked).toBe(false);
    await button(wrapper, "Save repository selection").trigger("click");
    await flushPromises();
    expect(mocks.select).toHaveBeenCalledWith(
      "attempt-A", "new-installation", [], 0, 0, expect.any(AbortSignal), null,
    );
    expect(mocks.disconnect).not.toHaveBeenCalled();
  });

  it("clears pending saved choices and retained-connection context when the login changes", async () => {
    route.query = { github_attempt: "attempt-A" };
    const latePage = deferred<ReturnType<typeof reviewed>>();
    mocks.list.mockResolvedValue({
      data: [connection("other-A", "retained-owner-A", "other-installation", 2)],
    });
    mocks.candidates.mockResolvedValueOnce({
      data: {
        ...reviewed([repo("verified-A", true)]).data,
        selected_repositories: [repo("verified-A", true), repo("pending-A", true)],
        next_page: 2,
      },
    });
    mocks.candidates.mockReturnValueOnce(latePage.promise);
    const wrapper = render();
    await flushPromises();
    expect(wrapper.text()).toContain("org/repo-pending-A");
    expect(wrapper.text()).toContain("retained-owner-A");
    const signal = mocks.candidates.mock.calls[1]![2] as AbortSignal;

    mocks.list.mockResolvedValue({ data: [] });
    mocks.attempt.mockResolvedValue(attempt("attempt-B", "team-B"));
    mocks.candidates.mockResolvedValue({
      data: { ...reviewed([repo("saved-B", true)]).data, source_control_id: "connection-B" },
    });
    team.value = "team-B";
    user.value = { id: "user-B", current_team_id: "team-B", current_team: { name: "Private B" } };
    await flushPromises();
    expect(signal.aborted).toBe(true);
    route.query = { github_attempt: "attempt-B" };
    await flushPromises();
    latePage.resolve({
      data: { ...reviewed([repo("late-secret-A", true)]).data, page: 2 },
    });
    await flushPromises();
    expect(wrapper.text()).toContain("org/repo-saved-B");
    for (const old of ["org/repo-pending-A", "org/repo-verified-A", "org/repo-late-secret-A", "retained-owner-A"]) {
      expect(wrapper.text()).not.toContain(old);
    }
    expect(wrapper.find('[data-testid="github-unchanged-connections"]').exists()).toBe(false);
    await button(wrapper, "Save repository selection").trigger("click");
    await flushPromises();
    expect(mocks.select).toHaveBeenCalledWith(
      "attempt-B", "shared-installation", ["saved-B"], 3, 4,
      expect.any(AbortSignal), "connection-B",
    );
  });

  it("discards the draft preview on Cancel and keeps the saved connection count", async () => {
    route.query = { github_attempt: "attempt-A" };
    mocks.list.mockResolvedValue({
      data: [connection("connection-A", "reviewed-owner", "shared-installation", 1)],
    });
    mocks.candidates.mockResolvedValue(reviewed([repo("1", true), repo("2")]));
    const wrapper = render();
    await flushPromises();
    await wrapper.get('input[value="1"]').setValue(false);
    await wrapper.get('input[value="2"]').setValue(true);
    expect(wrapper.text()).toContain("0 kept · 1 added · 1 removed when saved");
    await button(wrapper, "Cancel").trigger("click");
    await flushPromises();
    expect(wrapper.find('[data-testid="github-selection"]').exists()).toBe(false);
    const saved = wrapper.get('[data-testid="github-connection"]');
    expect(saved.text()).toContain("reviewed-owner");
    expect(saved.text()).toContain("1 repository selected");
    expect(mocks.select).not.toHaveBeenCalled();
    expect(mocks.disconnect).not.toHaveBeenCalled();

    route.query = { github_attempt: "attempt-A" };
    await flushPromises();
    expect((wrapper.get('input[value="1"]').element as HTMLInputElement).checked).toBe(true);
    expect((wrapper.get('input[value="2"]').element as HTMLInputElement).checked).toBe(false);
    expect(wrapper.text()).toContain("1 kept · 0 added · 0 removed when saved");
  });
});
