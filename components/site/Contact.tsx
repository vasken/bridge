import { CONTACT } from "@/lib/site";
import css from "./Site.module.css";

/** How to reach the owner. The app stores ask for this wherever strangers meet. */
export function Contact() {
  if (!CONTACT) return null;
  return (
    <>
      <h2>Contact</h2>
      <p>
        Questions, problems, or something we should know about another player? Write to{" "}
        <a href={`mailto:${CONTACT}`} className={css.textLink}>
          {CONTACT}
        </a>
        .
      </p>
    </>
  );
}
