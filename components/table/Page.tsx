import css from "@/components/bridge-design/Table.module.css";

/** The frame of every shared-table screen but the table itself. */
export function Page({ controls, children }: { controls?: React.ReactNode; children: React.ReactNode }) {
  return (
    <main className={css.app}>
      <header className={css.topbar}>
        <h1>Bridge</h1>
        <span className={css.boardName} />
        {controls}
      </header>
      {children}
    </main>
  );
}
