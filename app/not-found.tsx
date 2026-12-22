import Link from "next/link";
import { Message } from "@/components/site/Message";
import css from "@/components/site/Site.module.css";

export const metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <Message
      title="Page not found"
      actions={
        <>
          <Link href="/play" className={css.primary}>
            Browse tables
          </Link>
          <Link href="/" className={css.secondary}>
            Play solo
          </Link>
        </>
      }
    >
      This link doesn’t lead to a page. Choose a table or play solo.
    </Message>
  );
}
