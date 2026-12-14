import { listen } from "@tauri-apps/api/event";
import { dispatch } from "@/app/store";
import { locate } from "@/features/browse/commands";
import { startSearch } from "@/features/browse/search";
import { reopenLastVault, loadModel, loadSettings } from "@/features/vault/commands";
import { startIndexing } from "@/features/vault/indexer";
import { api, inTauri } from "@/lib/bridge";

const LOCATE_EVENT = "locate-entry";

function startLocate(): () => void {
  if (!inTauri) return () => {};
  const stop = listen<string>(LOCATE_EVENT, async (event) => {
    dispatch({ type: "RESCANNED", view: await api.refresh() });
    locate(event.payload);
  });
  return () => void stop.then((unlisten) => unlisten());
}

/** Everything that runs on its own once the app is up. Idempotent across HMR. */
export function startServices(): () => void {
  void loadSettings();
  void loadModel();
  const stops = [startSearch(), startIndexing(), startLocate()];
  reopenLastVault();
  return () => stops.forEach((stop) => stop());
}
