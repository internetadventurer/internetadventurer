/**
 * Who sees something, in one shape everywhere: no circles and not public is "just you" (the default). Public exists
 * only while federation is on, and then means every approved follower and the public profile.
 */
export type Audience = { circles: string[]; public: boolean };
export type CircleRef = { id: string; name: string; kind?: string };

export const JUST_YOU: Audience = { circles: [], public: false };

/** The circles a check-in can go to: the member's, in their order, without the emergency circle. */
export const shareable = <T extends CircleRef>(circles: T[]) => circles.filter((c) => c.kind !== "safety");

/** "Just you", "Close friends", "Close friends and Family", "Friends, Family and 2 more", "Public: all your followers". */
export function describe(a: Audience, circles: CircleRef[], fedOn: boolean): string {
  if (a.public && fedOn) return "Public: all your followers and your public profile";
  const names = circles.filter((c) => a.circles.includes(c.id)).map((c) => c.name);
  if (!names.length) return "Just you";
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, 2).join(", ")} and ${names.length - 2} more`;
}

export const sameAudience = (a: Audience, b: Audience) =>
  a.public === b.public && a.circles.length === b.circles.length && a.circles.every((c) => b.circles.includes(c));

/** What a circle's precision lets its people see, in words. */
export const PRECISION: Record<string, { label: string; help: string }> = {
  none: { label: "Nothing", help: "They're connected, but see none of your history." },
  country: { label: "Countries", help: "The countries you've been to, and how often." },
  city: { label: "Cities", help: "Countries and cities, never the exact places." },
  place: { label: "Exact places", help: "Every place, except inside your privacy zones." },
};
