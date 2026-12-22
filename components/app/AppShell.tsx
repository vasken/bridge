"use client";

import { App } from "@capacitor/app";
import { SplashScreen } from "@capacitor/splash-screen";
import { useRouter } from "next/navigation";
import * as React from "react";
import { invitedTo, tableHref } from "@/lib/platform";

/** What the phone apps do around the pages. The website has none of this. */
export function AppShell() {
  useInvitations();
  React.useEffect(() => void SplashScreen.hide(), []);
  return null;
}

/** Opens the table when someone follows an invitation, wherever they are in the app. */
function useInvitations() {
  const router = useRouter();
  React.useEffect(() => {
    const open = (url?: string) => {
      const id = url && invitedTo(url);
      if (id) router.push(tableHref(id));
    };
    // The invitation that started the app arrives here too, as the phone keeps it for us.
    const listening = App.addListener("appUrlOpen", ({ url }) => open(url));
    return () => void listening.then((listener) => listener.remove());
  }, [router]);
}
