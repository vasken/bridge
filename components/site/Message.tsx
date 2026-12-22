import css from "./Site.module.css";
import { SitePage } from "./SitePage";

/** A page that says one thing, and what to do next. */
export function Message({
  title,
  children,
  actions,
}: {
  title: string;
  children: React.ReactNode;
  actions: React.ReactNode;
}) {
  return (
    <SitePage>
      <h1 className={css.heading}>{title}</h1>
      <p className={css.lead}>{children}</p>
      <div className={css.actions}>{actions}</div>
    </SitePage>
  );
}
