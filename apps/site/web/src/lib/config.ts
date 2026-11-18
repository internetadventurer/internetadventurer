import { useQuery } from "@tanstack/solid-query";
import { get } from "~/lib/api";

/** What the server allows right now (cost mode, game polling, Google hand-offs). Cached for a minute. */
type Features = { stored_ratings?: boolean; discovery?: boolean; friends?: boolean; stickers?: boolean };
export type PublicConfig = { features?: Features; mode?: "normal" | "low" | "minimal"; play?: { rooms: boolean; room_poll_ms: number; lobby_poll_ms: number }; snapshots?: boolean; map?: import("./basemap").MapConfig; logo?: string | null };
export const useConfig = () => useQuery<PublicConfig>(() => ({ queryKey: ["public-config"], queryFn: () => get("/api/v1/public/config"), staleTime: 60_000, retry: 1 }));
