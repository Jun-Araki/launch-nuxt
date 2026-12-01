import { computed, ref, watch } from "vue";
import type { Server } from "~/types";

export const isScriptServerReady = (
  server: Pick<Server, "connected" | "status" | "provisioned_at">,
) => server.connected && server.status === "running" && !!server.provisioned_at;

export interface SavedScript {
  id: string;
  name: string;
  run_as: "root" | "local";
  content: string;
  user_id: string;
  team_id: string | null;
  created_at: string;
  updated_at: string;
}

/** A context-scoped library, also used by server script selectors. */
export const useScripts = () => {
  const scripts = ref<SavedScript[]>([]);
  const isLoading = ref(false);
  const loadError = ref(false);
  const search = ref("");
  const { user } = useAuth();
  let request = 0;
  const fetchScripts = async () => {
    const current = ++request;
    isLoading.value = true;
    loadError.value = false;
    try {
      const response = await $api<{ data: SavedScript[] }>("/scripts");
      if (current === request) scripts.value = response.data;
    } catch {
      if (current === request) loadError.value = true;
    } finally {
      if (current === request) isLoading.value = false;
    }
  };
  watch(
    () => [user.value?.id, user.value?.current_team_id],
    () => {
      scripts.value = [];
      void fetchScripts();
    },
  );
  const filteredScripts = computed(() => {
    const query = search.value.trim().toLocaleLowerCase();
    return scripts.value.filter((script) =>
      script.name.toLocaleLowerCase().includes(query),
    );
  });
  const canEdit = (script: SavedScript) =>
    String(script.user_id) === String(user.value?.id);
  return {
    scripts,
    isLoading,
    loadError,
    search,
    filteredScripts,
    fetchScripts,
    canEdit,
  };
};
