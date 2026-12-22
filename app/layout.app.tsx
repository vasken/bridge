import { AppShell } from "@/components/app/AppShell";
import { PAGE_SCRIPT } from "@/lib/app-pages";
import RootLayout from "./layout";

export { metadata, viewport } from "./layout";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <RootLayout>
      <script dangerouslySetInnerHTML={{ __html: PAGE_SCRIPT }} />
      <AppShell />
      {children}
    </RootLayout>
  );
}
