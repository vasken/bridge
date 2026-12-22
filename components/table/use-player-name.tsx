"use client";

import Link from "next/link";
import * as React from "react";
import { load, save } from "@/components/bridge-design/storage";
import site from "@/components/site/Site.module.css";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { isApp } from "@/lib/platform";
import { nameIsAllowed } from "@/lib/table/names";
import { cleanName, MAX_NAME } from "@/lib/table/protocol";
import css from "./Tables.module.css";

const NAME_KEY = "bridge.name";
export const savedName = () => cleanName(load(NAME_KEY) ?? "");

/** Public tables need agreement to these. A later wording that matters gets another number. */
const TERMS_KEY = "bridge.terms";
const TERMS = "1";
export const agreedToTerms = () => load(TERMS_KEY) === TERMS;

type Pending = { action: string; run: ((name: string) => void) | null; terms: boolean };

/**
 * The player's name, asked for only when it is first needed. `withName` runs
 * something that needs one, asking first if there is none; `action` is what the
 * button then says, so that it finishes what the player began. `forStrangers` also
 * asks for agreement to the terms, once. `dialog` must be on the page.
 */
export function usePlayerName({ forStrangers = true } = {}) {
  const [name, setName] = React.useState(savedName);
  const [pending, setPending] = React.useState<Pending | null>(null);

  const withName = (action: string, run: (name: string) => void, strangers = forStrangers) => {
    const terms = strangers && !agreedToTerms();
    if (name && !terms) run(name);
    else setPending({ action, run, terms });
  };
  const changeName = () => setPending({ action: "Save name", run: null, terms: false });
  const finish = (chosen: string) => {
    save(NAME_KEY, chosen);
    if (pending?.terms) save(TERMS_KEY, TERMS);
    setName(chosen);
    setPending(null);
    pending?.run?.(chosen);
  };
  const dialog = (
    <Dialog open={pending !== null} onOpenChange={(open) => !open && setPending(null)}>
      <DialogContent className="max-w-md p-6">
        {pending && <NameForm name={name} {...pending} onDone={finish} />}
      </DialogContent>
    </Dialog>
  );
  return { name, withName, changeName, dialog };
}

function NameForm({
  name,
  action,
  terms,
  onDone,
}: {
  name: string;
  action: string;
  terms: boolean;
  onDone: (name: string) => void;
}) {
  const [text, setText] = React.useState(name);
  const [agreed, setAgreed] = React.useState(false);
  const [wrong, setWrong] = React.useState<string | null>(null);
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const chosen = cleanName(text);
    if (!chosen) setWrong("Enter a name first.");
    else if (!nameIsAllowed(chosen)) setWrong("Please choose another name.");
    else if (terms && !agreed) setWrong("Agree to the terms first.");
    else onDone(chosen);
  };
  return (
    <form className={css.dialog} onSubmit={submit}>
      <DialogTitle>Your name at the table</DialogTitle>
      <DialogDescription>Choose a name other players will see.</DialogDescription>
      <input
        value={text}
        maxLength={MAX_NAME}
        aria-label="Your name"
        aria-invalid={wrong !== null}
        aria-describedby={wrong ? "name-wrong" : undefined}
        autoComplete="nickname"
        // Password managers take this for a sign-in form.
        data-1p-ignore
        data-lpignore="true"
        onChange={(event) => {
          setText(event.target.value);
          setWrong(null);
        }}
      />
      {terms && (
        <label className={css.agree}>
          <input
            type="checkbox"
            checked={agreed}
            onChange={(event) => {
              setAgreed(event.target.checked);
              setWrong(null);
            }}
          />
          <span>
            I agree to the{" "}
            <Link href="/terms" target={isApp ? undefined : "_blank"} className={site.textLink}>
              terms
            </Link>
            : no offensive names, and no spoiling the game for others.
          </span>
        </label>
      )}
      {wrong && (
        <p id="name-wrong" role="alert" className={css.wrong}>
          {wrong}
        </p>
      )}
      <button type="submit" className={site.primary}>
        {action}
      </button>
    </form>
  );
}
