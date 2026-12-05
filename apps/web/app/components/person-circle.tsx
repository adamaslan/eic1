import { hueFor } from "@veil/core";
import { Avatar } from "~/components/avatar";

/**
 * Round avatar with a colored-initial fallback, Instagram-style. The initial always renders;
 * when the person has a stored avatar it is drawn on top and covers it, so there is no
 * "blank until loaded" flash and no second vault read. `ring` adds the unread gradient ring.
 */
export function PersonCircle({ id, name, authorId, size = 44, ring = false }: { id: string; name: string; authorId?: string | null; size?: number; ring?: boolean }) {
  const initial = name.replace(/^@/, "").slice(0, 1).toUpperCase() || "?";
  const hue = hueFor(id);
  return (
    <span
      aria-hidden="true"
      className="relative inline-flex shrink-0 items-center justify-center rounded-full"
      style={{ width: size + (ring ? 6 : 0), height: size + (ring ? 6 : 0), background: ring ? "conic-gradient(#feda75, #fa7e1e, #d62976, #962fbf, #4f5bd5, #feda75)" : undefined }}
    >
      <span
        className="relative flex items-center justify-center overflow-hidden rounded-full border-2 border-white font-bold text-white"
        style={{ width: size, height: size, background: `hsl(${hue} 55% 45%)`, fontSize: Math.round(size * 0.42) }}
      >
        {initial}
        {authorId !== null && (
          <span className="absolute inset-0 flex items-center justify-center [&>img]:h-full [&>img]:w-full [&>img]:object-cover">
            <Avatar authorId={authorId ?? undefined} label="" size={size} />
          </span>
        )}
      </span>
    </span>
  );
}
