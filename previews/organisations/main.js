import * as Vue from "vue";
import * as Icons from "lucide-vue-next";
import App from "./App.vue";
import Switcher from "../../components/shared/OrganisationSwitcher.vue";
import Avatar from "../../components/shared/OrganisationAvatar.vue";
import LaunchctlWordmark from "../../components/shared/LaunchctlWordmark.vue";
import TeamSwitcher from "../../components/shared/TeamSwitcher.vue";
import TeamsTab from "../../components/settings/TeamsTab.vue";
import Sheet from "../../components/settings/Sheet.vue";
import CreateTeam from "../../components/settings/CreateTeam.vue";
import InviteMember from "../../components/settings/InviteMember.vue";
import LogoPicker from "../../components/settings/OrganisationLogoPicker.vue";
import BillingTab from "../../components/settings/BillingTab.vue";
import PricingModal from "../../components/billing/PricingModal.vue";
import ConfirmationDialog from "../../components/shared/ConfirmationDialog.vue";
import common from "../../i18n/locales/en/common.json";
import settings from "../../i18n/locales/en/settings.json";
const { ref, computed, h, defineComponent } = Vue;
const teams = ref([
  {
    id: "studio",
    user_id: "karthick",
    name: "Karthick Studio",
    image_path: null,
    image_url: "",
    personal_team: false,
    is_owner: true,
    is_subscribed: true,
  },
  {
    id: "personal",
    user_id: "karthick",
    name: "Personal workspace",
    image_path: null,
    image_url: "",
    personal_team: true,
    is_owner: true,
    is_subscribed: true,
  },
  {
    id: "ventures",
    user_id: "other",
    name: "PK Ventures",
    image_path: null,
    image_url: "",
    personal_team: false,
    is_owner: false,
    is_subscribed: true,
  },
]);
const user = ref({
  id: "karthick",
  name: "Karthick K",
  email: "hi@karti.dev",
  current_team_id: "studio",
  current_team: teams.value[0],
  role: "owner",
});
const members = ref([
  { id: "karthick", name: "Karthick K", email: "hi@karti.dev", role: "owner" },
  { id: "jun", name: "Jun Tanaka", email: "jun@example.com", role: "editor" },
]);
const invitations = ref([
  { id: "invite", email: "collaborator@example.com", role: "member" },
]);
const isOpen = ref(false),
  activeTab = ref("teams");
const updateTeam = (team) => {
  const i = teams.value.findIndex((t) => t.id === team.id);
  if (i < 0) teams.value.push(team);
  else teams.value[i] = team;
};
const fetchUser = async () => {
  user.value.current_team = teams.value.find(
    (t) => t.id === user.value.current_team_id,
  );
  user.value.role = user.value.current_team.is_owner ? "owner" : "member";
  return user.value;
};
const states = new Map();
const samplePlan = {
  id: "pro-demo",
  name: "Pro (sample)",
  monthly_pricing: 1000,
  description: "Sample organisation plan",
  features: [],
  options: { max_servers: 3 },
};
const sampleSubscription = {
  id: "sub-demo",
  plan: samplePlan,
  status: "active",
  ends_at: null,
};
Object.assign(window, Vue, {
  useState: (key, init) => {
    if (!states.has(key)) states.set(key, ref(init()));
    return states.get(key);
  },
  useAuth: () => ({ user, fetchUser }),
  useTeams: () => ({
    teams,
    loading: ref(false),
    loadTeams: async () => teams.value,
    updateTeam,
    removeTeam: (id) => {
      teams.value = teams.value.filter((t) => t.id !== id);
    },
  }),
  useApi: () => ({
    setCurrentTeamId: (id) => {
      user.value.current_team_id = id;
    },
    getAccessToken: () => "preview",
    getRefreshToken: () => "preview",
  }),
  useCan: () => ({
    canManageTeam: computed(() => user.value.role === "owner"),
  }),
  useImpersonation: () => ({ isImpersonating: ref(false) }),
  useActiveTeamRefresh: () => ({
    refreshActiveTeam: () => {
      isOpen.value = false;
    },
  }),
  navigateTo: async () => {},
  useSettingsSheet: () => ({
    isOpen,
    activeTab,
    open: (tab) => {
      activeTab.value = tab || "teams";
      isOpen.value = true;
    },
    close: () => {
      isOpen.value = false;
    },
  }),
  useI18n: () => ({
    locale: ref("en"),
    t: (key, params = {}) => {
      let result =
        key.split(".").reduce((o, k) => o?.[k], { ...common, ...settings }) ||
        key;
      return String(result).replace(/\{(\w+)\}/g, (_, k) =>
        String(params[k] ?? ""),
      );
    },
  }),
  $api: async (url, options = {}) => {
    const parts = url.split("/").filter(Boolean),
      method = options.method || "GET",
      body = options.body || {};
    let team = teams.value.find((t) => t.id === parts[1]);
    if (parts[0] === "billing") {
      if (method === "GET")
        return {
          data: {
            subscription_plans: [samplePlan],
            subscriptions:
              user.value.current_team_id === "studio"
                ? [sampleSubscription]
                : [],
            server_count: 2,
            receipts: [],
          },
        };
      if (parts[1] === "cancel-subscription")
        sampleSubscription.ends_at = "2027-01-01T00:00:00Z";
      else if (parts[1] === "resume-subscription")
        sampleSubscription.ends_at = null;
      else throw new Error("Checkout is disabled in this local preview");
      return { data: {} };
    }
    if (parts.length === 1) {
      if (method === "POST") {
        team = {
          ...teams.value[0],
          id: "org-" + Date.now(),
          name: body.name,
          image_path: null,
        };
        updateTeam(team);
      }
      return { data: method === "GET" ? teams.value : team };
    }
    if (parts[2] === "logo") {
      const file = body instanceof FormData ? body.get("logo") : null;
      const image =
        method === "POST"
          ? await new Promise((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(reader.result);
              reader.onerror = reject;
              reader.readAsDataURL(file);
            })
          : "";
      team = { ...team, image_url: image, image_path: null, has_logo: !!image };
      updateTeam(team);
      return { data: team };
    }
    if (parts[2] === "switch") {
      user.value.current_team_id = team.id;
      await fetchUser();
      return { data: user.value };
    }
    if (parts[2] === "members") {
      if (method === "PUT") {
        const m = members.value.find((m) => m.id === parts[3]);
        if (m) m.role = body.role;
      }
      return { data: members.value };
    }
    if (parts[2] === "invitations") {
      if (method === "POST" && !parts[3])
        invitations.value.push({ id: String(Date.now()), ...body });
      if (method === "DELETE")
        invitations.value = invitations.value.filter((i) => i.id !== parts[3]);
      return { data: invitations.value };
    }
    if (method === "PUT") {
      team = { ...team, name: body.name };
      updateTeam(team);
    }
    if (method === "DELETE") {
      teams.value = teams.value.filter((t) => t.id !== team.id);
      team = teams.value.find((t) => t.id === body.transfer_to_team_id);
    }
    return { data: team };
  },
});
const app = Vue.createApp(App);
const Icon = defineComponent({
  props: ["name"],
  setup: (props) => () =>
    h(
      Icons[
        props.name
          ?.replace("lucide:", "")
          .split("-")
          .map((x) => x[0]?.toUpperCase() + x.slice(1))
          .join("")
      ] || Icons.Circle,
    ),
});
for (const [name, component] of Object.entries({
  Icon,
  SharedOrganisationSwitcher: Switcher,
  SharedOrganisationAvatar: Avatar,
  SharedLaunchctlWordmark: LaunchctlWordmark,
  SharedTeamSwitcher: TeamSwitcher,
  SettingsTeamsTab: TeamsTab,
  SettingsSheet: Sheet,
  SettingsCreateTeam: CreateTeam,
  SettingsInviteMember: InviteMember,
  SettingsOrganisationLogoPicker: LogoPicker,
  SettingsBillingTab: BillingTab,
  BillingPricingModal: PricingModal,
  SharedConfirmationDialog: ConfirmationDialog,
}))
  app.component(name, component);
for (const name of [
  "General",
  "Connections",
  "SshKeys",
  "Security",
  "Notifications",
  "Danger",
])
  app.component("Settings" + name + "Tab", {
    render: () =>
      h(
        "p",
        { class: "px-6 text-sm text-muted-foreground" },
        "This preview focuses on organisation settings.",
      ),
  });
app.mount("#app");
