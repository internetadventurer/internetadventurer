import { useQuery } from "@tanstack/solid-query";
import { get } from "~/lib/api";

/** What the server allows right now (cost mode, game polling, Google hand-offs). Cached for a minute. */
export type PublicConfig = { mode?: "normal" | "light" | "minimal"; play?: { rooms: boolean; room_poll_ms: number; lobby_poll_ms: number }; snapshots?: boolean; map?: import("./basemap").MapConfig };
export const useConfig = () => useQuery<PublicConfig>(() => ({ queryKey: ["public-config"], queryFn: () => get("/api/v1/public/config"), staleTime: 60_000, retry: 1 }));
