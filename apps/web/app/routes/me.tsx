import { useEffect, useState } from "react";
import { Link } from "react-router";
import type { Route } from "./+types/me";
import { Window } from "~/ui95/Window";
import { SignInNav } from "~/components/sign-in-nav";
import { AccountPanel } from "~/components/account-panel";
import { accountsAvailable } from "~/platform/account";

export function meta(_args: Route.MetaArgs) {
  return [{ title: "Account — Everybody is Cool" }];
}

/** Outside the desktop layout: a second device must be able to sign in before it has a vault. */
export default function Me() {
  // The session lives in the browser, so render the panel only after mounting.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return (
    <main className="w95-desktop min-h-screen p-3">
      <div className="mx-auto flex max-w-5xl flex-col gap-5">
        <SignInNav />
        <div className="w-full max-w-xl self-center">
          <Window title="Your account">
            {!accountsAvailable ? <p className="text-[12px]">Accounts are not switched on here.</p> : mounted ? <AccountPanel /> : null}
            <p className="mt-3 text-[12px]">
              <Link to="/" className="text-[var(--w95-link)] underline">Back to home</Link>
            </p>
          </Window>
        </div>
      </div>
    </main>
  );
}
