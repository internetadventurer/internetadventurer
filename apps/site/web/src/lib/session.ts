import { useQuery } from "@tanstack/solid-query";

type Session = { user: any | null; configured?: boolean; connect?: string; login?: string };

/** Who is signed in (user is null for visitors). */
export function useSession() {
  return useQuery<Session>(() => ({
    queryKey: ["session"],
    queryFn: async () => {
      const r = await fetch("/api/v1/session");
      if (!r.ok) throw new Error(`${r.status}`);
      return r.json();
    },
    staleTime: 60_000,
  }));
}

export const approved = (s?: Session) => s?.user?.status === "approved";
/** Visitors ask for the shared, CDN-cached copy of a page's data (?as=guest); members get their own. */
export const guest = (s?: Session) => (s?.user ? {} : { as: "guest" });
export const LOGIN = "/authentication/login";          // the sign-in page every "Sign in" link points to
export const FOURSQUARE = "/api/authentication/foursquare";  // starts Foursquare OAuth
