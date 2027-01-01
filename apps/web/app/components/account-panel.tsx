import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router";
import { MIN_PASSWORD_LENGTH, RESERVED_USERNAMES, SocialError, USERNAME_PATTERN, type AccountFriend, type AccountProfile, type AccountUser } from "@veil/social";
import { loadSettings } from "@veil/features";
import { Button95 } from "~/ui95/Button95";
import { accountClient, passwordLoginAvailable, publicIdentity } from "~/platform/account";
import { useSessionStore } from "~/platform/session";

const inputClass = "w-full bg-white px-1.5 py-1 text-[16px] text-[var(--w95-ink)] outline-none";

type State =
  | { status: "loading" }
  | { status: "signed-out" }
  | { status: "failed" }
  | { status: "ready"; user: AccountUser; profile: AccountProfile | null; friends: AccountFriend[] };

function message(caught: unknown): string {
  return caught instanceof SocialError ? caught.message : "Something went wrong. Try again.";
}

/** Log in with a username and password or with Google, and keep a friend list that follows you between devices. */
export function AccountPanel() {
  const vault = useSessionStore((state) => state.vault);
  const [state, setState] = useState<State>({ status: "loading" });
  const [username, setUsername] = useState("");
  const [loginName, setLoginName] = useState("");
  const [password, setPassword] = useState("");
  const [friendName, setFriendName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Only the newest load may write, so a slow earlier one cannot bring back a signed-out account.
  const latest = useRef(0);
  const load = useCallback(async () => {
    const run = ++latest.current;
    const show = (next: State) => {
      if (run === latest.current) setState(next);
    };
    try {
      const client = accountClient();
      const user = await client.user();
      if (!user) return show({ status: "signed-out" });
      const profile = await client.myProfile(user.id);
      show({ status: "ready", user, profile, friends: profile ? await client.friends() : [] });
    } catch (caught) {
      if (run !== latest.current) return;
      setError(message(caught));
      setState({ status: "failed" });
    }
  }, []);

  useEffect(() => {
    void load();
    const refresh = () => {
      if (document.visibilityState === "visible") void load();
    };
    document.addEventListener("visibilitychange", refresh);
    return () => document.removeEventListener("visibilitychange", refresh);
  }, [load]);

  // Start the username from the handle already chosen on this device.
  useEffect(() => {
    if (!vault) return;
    void loadSettings(vault).then((settings) => {
      const suggested = (settings.handle ?? "").toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 30);
      if (suggested.length >= 3) setUsername((current) => current || suggested);
    });
  }, [vault]);

  async function run(action: () => Promise<string | void>) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const done = await action();
      await load();
      if (done) setNotice(done);
    } catch (caught) {
      // Another device may have changed the account since this screen loaded: show what is there now.
      await load();
      setError(message(caught));
    } finally {
      setBusy(false);
    }
  }

  const feedback = (
    <>
      {error && <p role="alert" className="text-[#800000]">{error}</p>}
      {notice && <p role="status">{notice}</p>}
    </>
  );

  if (state.status === "loading") return <p className="text-[12px]">Loading your account…</p>;
  if (state.status === "failed") {
    return (
      <div className="flex flex-col gap-2 text-[12px]">
        {feedback}
        <Button95 className="self-start" onClick={() => run(async () => undefined)}>Try again</Button95>
        <Button95 className="self-start" disabled={busy} onClick={() => run(async () => accountClient().signOut())}>Sign out on this device</Button95>
      </div>
    );
  }
  if (state.status === "signed-out") {
    const name = loginName.trim().replace(/^@/, "");
    const logIn = (event: FormEvent) => {
      event.preventDefault();
      void run(async () => {
        await accountClient().logInWithPassword(name, password);
        setPassword("");
      });
    };
    const create = () =>
      run(async () => {
        if (!USERNAME_PATTERN.test(name)) throw new SocialError("blocked", "Usernames are 3 to 30 letters, numbers or _.");
        if (RESERVED_USERNAMES.includes(name)) throw new SocialError("username_reserved", "That username is reserved. Pick another.");
        if (password.length < MIN_PASSWORD_LENGTH) throw new SocialError("weak_password", `Use at least ${MIN_PASSWORD_LENGTH} characters.`);
        await accountClient().createPasswordAccount(name, password);
        setPassword("");
      });
    return (
      <div className="flex flex-col gap-2 text-[12px]">
        <p>Log in to have the same username and friends on your phone and computer. Your vault stays on this device.</p>
        {passwordLoginAvailable && (
          <form className="flex flex-col gap-2" onSubmit={logIn}>
            <label className="flex flex-col gap-0.5">
              Username
              <input className={inputClass} name="username" autoComplete="username" value={loginName} maxLength={31} required
                autoCapitalize="none" autoCorrect="off" spellCheck={false} onChange={(event) => setLoginName(event.target.value.toLowerCase())} />
            </label>
            <label className="flex flex-col gap-0.5">
              Password
              <input className={inputClass} name="password" type="password" autoComplete="current-password" value={password} required
                onChange={(event) => setPassword(event.target.value)} />
            </label>
            <div className="flex flex-wrap gap-2">
              <Button95 type="submit" className="min-h-[44px]" disabled={busy}>Log in</Button95>
              <Button95 className="min-h-[44px]" disabled={busy || !name || !password} onClick={create}>Create account</Button95>
            </div>
            <p>A new password needs at least {MIN_PASSWORD_LENGTH} characters. There is no password reset, so keep it somewhere safe.</p>
          </form>
        )}
        {feedback}
        <Button95 className="min-h-[44px] self-start" disabled={busy} onClick={() => run(() => accountClient().signInWithGoogle(`${location.origin}/me`))}>
          Log in with Google
        </Button95>
        <p>The server sees your username, your vault's public signing key and author ID, friends and when you connect. With Google it also sees your email, name and photo. It never sees what is in your vault.</p>
      </div>
    );
  }

  const { user, profile, friends } = state;
  const signOut = (
    <Button95 className="self-start" disabled={busy} onClick={() => run(async () => accountClient().signOut())}>Sign out on this device</Button95>
  );

  if (!profile) {
    const fixed = user.passwordUsername;
    const chosen = fixed ?? username;
    const valid = USERNAME_PATTERN.test(chosen);
    return (
      <div className="flex flex-col gap-2 text-[12px]">
        <p>Signed in as {fixed ? `@${fixed}` : user.email}.</p>
        {vault ? (
          <form
            className="flex flex-col gap-2"
            onSubmit={(event: FormEvent) => {
              event.preventDefault();
              void run(async () => accountClient().createProfile(user.id, chosen, await publicIdentity(vault, user.id)));
            }}
          >
            {!fixed && (
              <>
                <label className="flex flex-col gap-0.5">
                  Choose a username
                  <input className={inputClass} value={username} maxLength={30} autoCapitalize="none" autoCorrect="off" spellCheck={false}
                    onChange={(event) => setUsername(event.target.value.toLowerCase())} />
                </label>
                <p>3 to 30 letters, numbers or _.</p>
              </>
            )}
            <Button95 type="submit" className="min-h-[44px] self-start" disabled={busy || !valid}>{fixed ? "Finish setting up" : "Save username"}</Button95>
          </form>
        ) : (
          <p>
            Open your vault once to finish your username. If you already use EIC on another device, sign in there first.{" "}
            <Link to="/unlock" state={{ from: "/me" }} className="text-[var(--w95-link)] underline">Open vault</Link>
          </p>
        )}
        {feedback}
        {signOut}
      </div>
    );
  }

  const incoming = friends.filter((friend) => friend.state === "incoming");
  const others = friends.filter((friend) => friend.state !== "incoming");
  return (
    <div className="flex flex-col gap-2 text-[12px]">
      <p>You are <b>@{profile.username}</b>{user.passwordUsername ? "" : ` (${user.email})`}.</p>
      <form
        className="flex items-end gap-2"
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          const name = friendName.trim().replace(/^@/, "").toLowerCase();
          void run(async () => {
            const result = await accountClient().addByUsername(name);
            setFriendName("");
            return result === "accepted" ? `You and @${name} are friends.` : `Request sent to @${name}.`;
          });
        }}
      >
        <label className="flex flex-1 flex-col gap-0.5">
          Add a friend by username
          <input className={inputClass} value={friendName} autoCapitalize="none" autoCorrect="off" spellCheck={false}
            onChange={(event) => setFriendName(event.target.value)} />
        </label>
        <Button95 type="submit" className="min-h-[44px]" disabled={busy || !friendName.trim()}>Add</Button95>
      </form>
      {feedback}
      {incoming.length > 0 && (
        <ul aria-label="Friend requests" className="flex flex-col gap-1">
          {incoming.map((friend) => (
            <li key={friend.userId} className="flex items-center justify-between gap-2 bg-white px-1.5 py-1">
              <span><b>@{friend.username}</b> wants to be friends</span>
              <span className="flex gap-2">
                <Button95 disabled={busy} onClick={() => run(() => accountClient().respond(friend.userId, true))}>Accept</Button95>
                <Button95 disabled={busy} onClick={() => run(() => accountClient().respond(friend.userId, false))}>Ignore</Button95>
              </span>
            </li>
          ))}
        </ul>
      )}
      {others.length === 0 ? (
        <p>No account friends yet.</p>
      ) : (
        <ul aria-label="Account friends" className="flex flex-col gap-1">
          {others.map((friend) => (
            <li key={friend.userId} className="flex items-center justify-between gap-2 bg-white px-1.5 py-1">
              <span><b>@{friend.username}</b>{friend.state === "requested" ? " · request sent" : ""}</span>
              <Button95 disabled={busy} onClick={() => run(() => accountClient().remove(friend.userId))}>
                {friend.state === "requested" ? "Cancel" : "Remove"}
              </Button95>
            </li>
          ))}
        </ul>
      )}
      {signOut}
    </div>
  );
}
