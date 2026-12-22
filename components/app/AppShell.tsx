"use client";

import { App } from "@capacitor/app";
import { Capacitor, registerPlugin, SystemBars, SystemBarsStyle } from "@capacitor/core";
import { SplashScreen } from "@capacitor/splash-screen";
import { useRouter } from "next/navigation";
import * as React from "react";
import { useMode, useTheme } from "@/components/site/theme";
import { invitedTo, tableHref } from "@/lib/platform";
import { THEMES } from "@/lib/themes";
import { answerBack } from "./back-button";
import "./app.css";

/** Ours: android/app/src/main/java/bridge/app/WindowColorPlugin.java. */
const WindowColor = registerPlugin<{ set(to: { color: string }): Promise<void> }>("WindowColor");

/** What the phone apps do around the pages. The website has none of this. */
export function AppShell() {
  useInvitations();
  useSplash();
  useStatusBar();
  useAndroidBack();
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

/** The splash stays until the first page is there, but never for long. */
function useSplash() {
  React.useEffect(() => {
    const giveUp = performance.now() + 10_000;
    const look = () => {
      if (document.querySelector("main") || performance.now() > giveUp) return void SplashScreen.hide();
      requestAnimationFrame(look);
    };
    look();
  }, []);
}

/** Light words in the phone's bar over a dark theme, and dark ones over a light theme. */
function useStatusBar() {
  const theme = useTheme();
  const mode = useMode();
  React.useEffect(() => {
    const bar = THEMES.find(({ id }) => id === theme)!.bar[mode];
    const [red, green, blue] = [1, 3, 5].map((at) => parseInt(bar.slice(at, at + 2), 16));
    const dark = 0.3 * red + 0.59 * green + 0.11 * blue < 128;
    void SystemBars.setStyle({ style: dark ? SystemBarsStyle.Dark : SystemBarsStyle.Light });
    if (Capacitor.getPlatform() === "android") void WindowColor.set({ color: bar });
  }, [theme, mode]);
}

function useAndroidBack() {
  const router = useRouter();
  React.useEffect(() => {
    const listening = App.addListener("backButton", ({ canGoBack }) => {
      if (answerBack()) return;
      if (/^\/(index\.html)?$/.test(location.pathname)) void App.minimizeApp();
      else if (canGoBack) router.back();
      else router.replace("/");
    });
    return () => void listening.then((listener) => listener.remove());
  }, [router]);
}
