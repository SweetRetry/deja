import { initialBrowse, reduceBrowse, type BrowseState } from "../features/browse/browse.ts";
import type { SessionEvent } from "../features/vault/events.ts";
import { initialVault, reduceVault, type VaultState } from "../features/vault/machine.ts";
import type { Ranking, Sort } from "../lib/types.ts";

export type Session = { vault: VaultState; browse: BrowseState };

export function initialSession(sort?: Sort, ranking?: Ranking): Session {
  return { vault: initialVault, browse: initialBrowse(sort, ranking) };
}

export function reduce(session: Session, event: SessionEvent): Session {
  if (event.type === "RESULTS" && event.request !== session.browse.request) return session;
  if ((event.type === "RESCANNED" || event.type === "SCOPED") && event.view.root !== session.vault.library?.root) {
    return session;
  }
  if (event.type === "DUPLICATES_RESULTS" && event.root !== session.vault.library?.root) {
    return session;
  }
  const vault = reduceVault(session.vault, event);
  const browse = reduceBrowse(session.browse, event);
  return vault === session.vault && browse === session.browse ? session : { vault, browse };
}
