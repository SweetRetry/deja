import { listen } from "@tauri-apps/api/event";
import { dispatch } from "@/app/store";
import { locate } from "@/features/browse/commands";
import { api, inTauri } from "@/lib/bridge";
import { openVault } from "./commands";

/** Must match the event names in src-tauri/src/tray.rs. */
const OPEN_VAULT_EVENT = "tray-open-vault";
const LOCATE_EVENT = "locate-entry";

/** The native side asks for two things: a recent folder picked from the menu
 *  bar opens like a picked one, and a file saved from Chrome is shown on the
 *  wall, rescanned first since it may be newer than the last poll. The browser
 *  build has neither. */
export function startTray(): () => void {
  if (!inTauri) return () => {};
  const stops = [
    listen<string>(OPEN_VAULT_EVENT, (event) => void openVault(event.payload)),
    listen<string>(LOCATE_EVENT, async (event) => {
      dispatch({ type: "RESCANNED", view: await api.refresh() });
      locate(event.payload);
    }),
  ];
  return () => stops.forEach((stop) => void stop.then((unlisten) => unlisten()));
}
