import { flushPromises, shallowMount, type VueWrapper } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import OrganisationLogoPicker from "../../components/settings/OrganisationLogoPicker.vue";
import type { Team } from "~/types";

const mocks = vi.hoisted(() => ({
  api: vi.fn(),
  success: vi.fn(),
  createObjectURL: vi.fn(),
  revokeObjectURL: vi.fn(),
}));
vi.mock("vue-sonner", () => ({ toast: { success: mocks.success } }));

const team: Team = {
  id: "studio",
  user_id: "owner",
  name: "Studio",
  has_logo: true,
  image_path: null,
  image_url: "data:image/png;base64,c2F2ZWQ=",
  personal_team: false,
  is_subscribed: true,
  is_owner: true,
  created_at: "",
  updated_at: "",
};

const mounted: VueWrapper[] = [];
function mountPicker(props: { disabled?: boolean; team?: Team } = {}) {
  const wrapper = shallowMount(OrganisationLogoPicker, {
    props: { team: { ...team }, ...props },
    global: {
      stubs: {
        Icon: true,
        SharedOrganisationAvatar: {
          props: ["name", "src"],
          template: '<img :src="src" :alt="name" />',
        },
        Button: { template: "<button><slot /></button>" },
      },
    },
  });
  mounted.push(wrapper);
  return wrapper;
}
const state = (wrapper: ReturnType<typeof mountPicker>) =>
  (
    wrapper.vm.$ as unknown as {
      setupState: {
        save: (remove?: boolean) => Promise<void>;
        reset: () => void;
      };
    }
  ).setupState;

async function choose(
  wrapper: ReturnType<typeof mountPicker>,
  file: File | undefined,
) {
  const input = wrapper.get('input[type="file"]');
  Object.defineProperty(input.element, "files", {
    configurable: true,
    value: file ? [file] : [],
  });
  await input.trigger("change");
}
const png = (name = "logo.png") =>
  new File(["image bytes"], name, { type: "image/png" });
const deferred = <T>() => {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
};

beforeEach(() => {
  mocks.api.mockReset().mockResolvedValue({ data: { ...team } });
  mocks.success.mockReset();
  mocks.createObjectURL
    .mockReset()
    .mockImplementation((file: File) => `blob:${file.name}`);
  mocks.revokeObjectURL.mockReset();
  vi.stubGlobal("$api", mocks.api);
  vi.stubGlobal("useI18n", () => ({ t: (key: string) => key }));
  Object.defineProperty(URL, "createObjectURL", {
    configurable: true,
    value: mocks.createObjectURL,
  });
  Object.defineProperty(URL, "revokeObjectURL", {
    configurable: true,
    value: mocks.revokeObjectURL,
  });
});
afterEach(() => {
  for (const wrapper of mounted.splice(0)) wrapper.unmount();
  vi.unstubAllGlobals();
});

describe("organisation logo media picker", () => {
  it.each(["image/png", "image/jpeg"])(
    "previews and uploads %s as multipart media",
    async (type) => {
      const wrapper = mountPicker();
      const file = new File(["raster"], "brand-image", { type });
      await choose(wrapper, file);
      expect(wrapper.get("img").attributes("src")).toBe("blob:brand-image");
      expect(wrapper.text()).toContain("brand-image");
      await state(wrapper).save();
      expect(mocks.api).toHaveBeenCalledTimes(1);
      const [url, options] = mocks.api.mock.calls[0];
      expect(url).toBe("/teams/studio/logo");
      expect(options.method).toBe("POST");
      expect(options.body).toBeInstanceOf(FormData);
      expect(options.body.get("logo")).toBe(file);
      expect(options.headers).toBeUndefined(); // Browser must set the multipart boundary.
      expect(wrapper.emitted("updated")).toEqual([[team]]);
      expect(wrapper.emitted("busy")).toEqual([[true], [false]]);
      expect(mocks.revokeObjectURL).toHaveBeenCalledWith("blob:brand-image");
    },
  );

  it.each([
    [
      "SVG",
      new File(["<svg />"], "logo.svg", { type: "image/svg+xml" }),
      "logoInvalid",
    ],
    ["unknown MIME", new File(["png"], "logo.png"), "logoInvalid"],
    ["empty", new File([], "empty.png", { type: "image/png" }), "logoTooLarge"],
    [
      "oversized",
      new File([new Uint8Array(2 * 1024 * 1024 + 1)], "large.jpg", {
        type: "image/jpeg",
      }),
      "logoTooLarge",
    ],
  ])(
    "rejects %s media before sending a request",
    async (_name, file, errorKey) => {
      const wrapper = mountPicker();
      await choose(wrapper, file as File);
      expect(wrapper.get('[role="alert"]').text()).toBe(
        `settings.teams.${errorKey}`,
      );
      expect(wrapper.get("img").attributes("src")).toBe(team.image_url);
      await state(wrapper).save();
      expect(mocks.api).not.toHaveBeenCalled();
      expect(mocks.createObjectURL).not.toHaveBeenCalled();
    },
  );

  it("removes an existing logo without a multipart body", async () => {
    const wrapper = mountPicker();
    const removed = { ...team, has_logo: false, image_url: "" };
    mocks.api.mockResolvedValue({ data: removed });
    await state(wrapper).save(true);
    expect(mocks.api).toHaveBeenCalledWith("/teams/studio/logo", {
      method: "DELETE",
    });
    expect(wrapper.emitted("updated")).toEqual([[removed]]);
    expect(mocks.success).toHaveBeenCalledWith("settings.teams.logoRemoved");
  });

  it("keeps the selected preview on upload failure so the user can retry", async () => {
    const wrapper = mountPicker();
    await choose(wrapper, png());
    mocks.api.mockRejectedValueOnce(new Error("upload failed"));
    await state(wrapper).save();
    expect(wrapper.get('[role="alert"]').text()).toBe(
      "settings.teams.logoSaveFailed",
    );
    expect(wrapper.get("img").attributes("src")).toBe("blob:logo.png");
    expect(wrapper.emitted("updated")).toBeUndefined();
    expect(mocks.revokeObjectURL).not.toHaveBeenCalled();
    await state(wrapper).save();
    expect(mocks.api).toHaveBeenCalledTimes(2);
    expect(wrapper.find('[role="alert"]').exists()).toBe(false);
  });

  it("preserves the saved logo when removal fails", async () => {
    const wrapper = mountPicker();
    mocks.api.mockRejectedValueOnce(new Error("delete failed"));
    await state(wrapper).save(true);
    expect(wrapper.get("img").attributes("src")).toBe(team.image_url);
    expect(wrapper.emitted("updated")).toBeUndefined();
    expect(wrapper.find('[role="alert"]').exists()).toBe(true);
  });

  it("blocks duplicate submissions and selection while upload is in flight", async () => {
    const wrapper = mountPicker();
    await choose(wrapper, png());
    const request = deferred<{ data: Team }>();
    mocks.api.mockReturnValueOnce(request.promise);
    const first = state(wrapper).save();
    await flushPromises();
    await state(wrapper).save();
    await state(wrapper).save(true);
    await choose(wrapper, png("replacement.png"));
    expect(mocks.api).toHaveBeenCalledTimes(1);
    expect(
      wrapper.get('input[type="file"]').attributes("disabled"),
    ).toBeDefined();
    expect(wrapper.get("img").attributes("src")).toBe("blob:logo.png");
    request.resolve({ data: team });
    await first;
  });

  it("disables selection and mutation when the user cannot manage the logo", async () => {
    const wrapper = mountPicker({ disabled: true });
    await choose(wrapper, png());
    await state(wrapper).save();
    await state(wrapper).save(true);
    expect(mocks.api).not.toHaveBeenCalled();
    expect(mocks.createObjectURL).not.toHaveBeenCalled();
    expect(
      wrapper.get('input[type="file"]').attributes("disabled"),
    ).toBeDefined();
    expect(
      wrapper
        .findAll("button")
        .every((button) => button.attributes("disabled") !== undefined),
    ).toBe(true);
  });

  it("releases object URLs when replacing, cancelling, and unmounting", async () => {
    const wrapper = mountPicker();
    await choose(wrapper, png("first.png"));
    await choose(wrapper, png("second.png"));
    expect(mocks.revokeObjectURL).toHaveBeenCalledWith("blob:first.png");
    state(wrapper).reset();
    await flushPromises();
    expect(mocks.revokeObjectURL).toHaveBeenCalledWith("blob:second.png");
    expect(wrapper.get("img").attributes("src")).toBe(team.image_url);
    await choose(wrapper, png("third.png"));
    wrapper.unmount();
    expect(mocks.revokeObjectURL).toHaveBeenCalledWith("blob:third.png");
  });

  it("does not replace a preview when the file dialog is cancelled", async () => {
    const wrapper = mountPicker();
    await choose(wrapper, png());
    await choose(wrapper, undefined);
    expect(wrapper.get("img").attributes("src")).toBe("blob:logo.png");
    expect(mocks.revokeObjectURL).not.toHaveBeenCalled();
  });

  it("ignores a successful response after switching to another organisation", async () => {
    const wrapper = mountPicker();
    await choose(wrapper, png());
    const request = deferred<{ data: Team }>();
    mocks.api.mockReturnValueOnce(request.promise);
    const save = state(wrapper).save();
    await wrapper.setProps({
      team: {
        ...team,
        id: "different",
        image_url: "data:image/png;base64,bmV3",
      },
    });
    request.resolve({ data: team });
    await save;
    expect(wrapper.emitted("updated")).toBeUndefined();
    expect(mocks.success).not.toHaveBeenCalled();
    expect(wrapper.get("img").attributes("src")).toBe(
      "data:image/png;base64,bmV3",
    );
    expect(mocks.revokeObjectURL).toHaveBeenCalledWith("blob:logo.png");
  });

  it("ignores a failed response after unmounting", async () => {
    const wrapper = mountPicker();
    await choose(wrapper, png());
    const request = deferred<{ data: Team }>();
    mocks.api.mockReturnValueOnce(request.promise);
    const save = state(wrapper).save();
    wrapper.unmount();
    request.reject(new Error("late failure"));
    await save;
    expect(wrapper.emitted("updated")).toBeUndefined();
    expect(mocks.success).not.toHaveBeenCalled();
    expect(mocks.revokeObjectURL).toHaveBeenCalledWith("blob:logo.png");
  });
});
