/**
 * The one gate for everything federated in the interface. While the member hasn't switched federation on, nothing
 * federated renders anywhere (no Public audience, no followers in circles); the privacy center is where it's turned on.
 */
import { useQuery } from "@tanstack/solid-query";
import { get } from "~/lib/api";
import { qk } from "./api";

export type Federation = { enabled: boolean; can_enable: boolean; address: string | null; followers: any[]; following: any[] };

export function useFederation() {
  const q = useQuery(() => ({ queryKey: qk.federation, queryFn: () => get<Federation>("/api/v1/federation"), staleTime: 60_000 }));
  return { enabled: () => q.data?.enabled === true, data: () => q.data };
}
