import { Avatar } from "~/components/avatar";
import { Link, Navigate, Outlet, useLocation } from "react-router";
import { useClock } from "@veil/features";
import { useFeatureEnabled } from "~/platform/use-gate";
import { Bevel } from "~/ui95/Bevel";
import { Taskbar } from "~/ui95/Taskbar";
import { PlayerAudio } from "~/components/player-audio";
import { usePlayerStore } from "~/platform/player-store";
import { useEffect, useMemo } from "react";
import { motion } from "motion/react";
import { useSessionStore } from "~/platform/session";
import { useCassetteBookmark } from "~/platform/use-cassette-bookmark";
import { useThemeStore } from "~/platform/theme-store";
import type { StartItem } from "~/ui95/StartMenu";
import { createRelayAppliedAnnouncer, startRelayBackground } from "~/platform/relay-background";
import { useInbox } from "~/platform/use-inbox";

const TABS = [
  { id: "home", label: "Home" },
  { id: "feed", label: "Feed" },
  { id: "market", label: "Market" },
  { id: "compose", label: "+ Post" },
  { id: "messages", label: "Messages" },
  { id: "discover", label: "Discover" },
  { id: "draw", label: "Paint" },
  { id: "play", label: "Play" },
  { id: "tools", label: "Tools" },
  { id: "connections", label: "Connections" },
  { id: "graph", label: "Graph" },
  { id: "vault", label: "Vault" },
];

const START_ITEMS: StartItem[] = [
  { to: "/", label: "Home", icon: "🏠" },
  { to: "/feed", label: "Feed", icon: "📰" },
  { to: "/compose", label: "New post", icon: "✏️" },
  { to: "/draw", label: "Paint", icon: "🖌️" },
  { to: "/tools/play", label: "Play", icon: "🎲" },
  { to: "/tools/journal", label: "Journal", icon: "📓" },
  { to: "/tools/music", label: "Music", icon: "🎵" },
  { to: "/tools/calendar", label: "Calendar", icon: "📅" },
  { to: "/messages", label: "Messages", icon: "💬" },
  { to: "/connections", label: "Friends", icon: "💌" },
  { to: "/discover", label: "Discover", icon: "🔎" },
  { to: "/profile", label: "My profile", icon: "😎" },
  { to: "/stickers", label: "Avatar stickers", icon: "⭐" },
];

// Every desktop screen needs an unlocked vault. Locking anywhere sends the user to /unlock.
export default function DesktopLayout() {
  const vault = useSessionStore((state) => state.vault);
  const lock = useSessionStore((state) => state.lock);
  const resuming = useSessionStore((state) => state.resuming);
  const { pathname, search, hash } = useLocation();
  const now = useClock();
  const graphEnabled = useFeatureEnabled(vault, "graph");
  // Unread conversations for the Messages tab badge, the way Direct shows a count on its icon.
  const unreadThreads = useInbox(vault).entries?.filter((entry) => entry.unread > 0).length ?? 0;
  const tabs = TABS.filter((tab) => (tab.id === "graph" ? graphEnabled : true));
  const party = useThemeStore((state) => state.theme.motion === "party");
  const transitionStyle = useThemeStore((state) => state.theme.transition);
  const oneHand = useThemeStore((state) => state.theme.oneHand);
  const marquee = useThemeStore((state) => state.theme.marquee);

  // Stable identity: <Navigate> re-navigates whenever its state object changes, so a fresh
  // object on every render loops while the unlock route is still loading.
  const from = `${pathname}${search}${hash}`;
  const redirectState = useMemo(() => ({ from }), [from]);

  // Locking or switching vaults must stop the music and drop private playlist state,
  // not just leave the player running against a locked vault.
  useEffect(() => {
    if (!vault) usePlayerStore.getState().resetAll();
  }, [vault]);

  // Opt-in only: a no-op unless "Cassette bookmark" is switched on in the Cookie Jar.
  useCassetteBookmark(Boolean(vault));

  // Friends' messages arrive while the app is open and unlocked, not only inside an open chat.
  // The owner of this effect is the vault: switching or locking stops the pass first.
  useEffect(() => {
    const endpoint = import.meta.env.VITE_EIC_RELAY_ENDPOINT as string | undefined;
    if (!vault || !endpoint) return;
    // Tells this tab and the others when a pass saved something, so every open chat and inbox repaints.
    const announcer = createRelayAppliedAnnouncer();
    const stop = startRelayBackground({
      vault, endpoint, isCurrent: () => useSessionStore.getState().vault === vault,
      onPass: (result) => { if (result.received > 0 || (result.receipts ?? 0) > 0) announcer.announce(); },
    });
    return () => { stop(); announcer.close(); };
  }, [vault]);

  if (!vault && resuming) {
    return <p className="p-2 text-[12px] text-white">Opening your desktop…</p>;
  }
  if (!vault) {
    return <Navigate to="/unlock" replace state={redirectState} />;
  }

  const active = pathname === "/" ? "home" : pathname.startsWith("/market") ? "market" : pathname.startsWith("/compose")
      ? "compose"
      : pathname.startsWith("/draw")
        ? "draw"
      : pathname.startsWith("/tools/play")
        ? "play"
      : pathname.startsWith("/tools")
        ? "tools"
      : pathname.startsWith("/messages") || pathname.startsWith("/chat/")
        ? "messages"
      : pathname.startsWith("/discover")
        ? "discover"
      : pathname.startsWith("/profile") || pathname.startsWith("/stickers")
        ? "profile"
      : pathname.startsWith("/connections")
        ? "connections"
        : pathname.startsWith("/graph")
          ? "graph"
        : pathname.startsWith("/vault")
          ? "vault"
          : "feed";
  const clock = now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const sectionTitle = pathname.startsWith("/chat/") ? "Chat"
    : pathname.startsWith("/messages") ? "Messages"
    : pathname.startsWith("/profile") ? "Profile"
    : pathname.startsWith("/stickers") ? "Avatar stickers"
    : TABS.find((tab) => tab.id === active)?.label ?? "Feed";

  return (
    // The shell is exactly the viewport height and never scrolls itself: the main region
// is the scroll container, so the taskbar below it always reserves its space and page
// content can never slide underneath it (the old fixed taskbar overlapped the bottom
// of slightly-taller-than-viewport pages with no way to scroll clear).
    <div className="w95-desktop flex h-screen h-dvh flex-col">
      {/* Desktop icons: decorative shortcuts that repeat the tab row, so they are hidden from
          assistive tech and skipped by Tab. Not draggable (see the ideas doc). */}
      <header className="p-2 pb-0" style={{ order: oneHand ? 2 : 0 }}>
        <div className="mb-1 hidden gap-2 sm:flex" aria-hidden="true">
          {[
            ["/tools/journal", "📓", "Journal"],
            ["/draw", "🖌️", "Paint"],
            ["/tools/music", "🎵", "Music"],
            ["/messages", "💬", "Messages"],
            ["/connections", "💌", "Friends"],
          ].map(([to, glyph, label]) => (
            <Link key={to} to={to} tabIndex={-1} className="flex w-16 flex-col items-center text-center text-[11px] text-white [text-shadow:1px_1px_0_#000]">
              <span aria-hidden="true" className="text-[22px]">{glyph}</span>
              {label}
            </Link>
          ))}
        </div>
        <div className="mb-1 flex items-center gap-2"><Avatar /><Link to="/profile" className="text-[12px] text-white underline [text-shadow:1px_1px_0_#000]">My profile</Link><Link to="/stickers" className="text-[12px] text-white underline [text-shadow:1px_1px_0_#000]">Avatar stickers</Link></div>
        {/* One row that scrolls sideways on phones instead of stacking into a wall of tabs. */}
        <nav aria-label="Main navigation" className="-mx-2 flex snap-x gap-1 overflow-x-auto px-2 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
          {tabs.map((tab) => (
            <div
              key={tab.id}
              className={`relative shrink-0 snap-start transition-transform duration-150 active:scale-95 ${party ? "hover:-translate-y-0.5" : ""}`}
            >
              <Bevel variant={tab.id === active ? "in" : "out"}>
                <Link
                  to={tab.id === "home" ? "/" : tab.id === "play" ? "/tools/play" : `/${tab.id}`}
                  aria-current={tab.id === active ? "page" : undefined}
                  className={`block min-h-[44px] bg-[var(--w95-face)] px-3 py-1 text-[12px] whitespace-nowrap text-[var(--w95-ink)] sm:min-h-0 ${tab.id === active ? "translate-x-px translate-y-px font-bold" : ""}`}
                >
                  {tab.label}
                  {tab.id === "messages" && unreadThreads > 0 && (
                    <span className="ml-1 inline-flex min-w-[18px] items-center justify-center rounded-full bg-[#ff3040] px-1 text-[11px] font-bold leading-[18px] text-white" aria-label={`${unreadThreads} unread conversation${unreadThreads === 1 ? "" : "s"}`}>
                      {unreadThreads}
                    </span>
                  )}
                </Link>
              </Bevel>
              {tab.id === active && (
                <motion.span
                  layoutId="w95-active-tab"
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-2 bottom-1 h-[2px] bg-[var(--w95-accent)]"
                  transition={{ type: "spring", stiffness: 500, damping: 35 }}
                />
              )}
            </div>
          ))}
        </nav>
      </header>
      <main className="min-h-0 flex-1 overflow-y-auto p-2" style={{ order: oneHand ? 1 : 0 }}>
        {/* Enter-only page transition: no AnimatePresence, so the old route never lingers.
            Keyed by section, not full path, so /chat/a -> /chat/b keeps its instance. */}
        <motion.div
          key={pathname.split("/")[1] ?? ""}
          className="w95-zoom"
          initial={transitionStyle === "none" ? false : transitionStyle === "slide" ? { opacity: 0, x: 40 } : party ? { opacity: 0, y: 14, scale: 0.98 } : { opacity: 0.4, y: 4 }}
          animate={{ opacity: 1, y: 0, x: 0, scale: 1 }}
          transition={transitionStyle === "slide" ? { type: "spring", stiffness: 320, damping: 30 } : party ? { type: "spring", stiffness: 300, damping: 22 } : { duration: 0.15, ease: "easeOut" }}
        >
          <Outlet />
        </motion.div>
      </main>
      <PlayerAudio />
      <div style={{ order: oneHand ? 3 : 0 }}>
        <Taskbar startLabel="Lock" onStart={lock} clock={clock} startItems={START_ITEMS}>
          {/* Keep the exact current route, including nested screens and query state. */}
          <Link
            to={`${pathname}${search}${hash}`}
            aria-current="page"
            className="flex min-h-[36px] min-w-0 max-w-[220px] items-center truncate bg-[var(--w95-face)] px-2 text-[12px] font-bold text-[var(--w95-ink)] sm:min-h-0"
          >
            <Bevel variant="in">
              <span className="block truncate px-2 py-0.5">{sectionTitle}</span>
            </Bevel>
          </Link>
          {marquee && (
            <span className="hidden min-w-0 flex-1 self-center overflow-hidden whitespace-nowrap text-[12px] text-[var(--w95-ink)] sm:block" aria-label="Tip">
              <span className="w95-marquee-track">Tip: press Ctrl+Esc to open Start · type hotdog for a surprise · Display Properties is in the tray</span>
            </span>
          )}
        </Taskbar>
      </div>
    </div>
  );
}
