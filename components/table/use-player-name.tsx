"use client";

import * as React from "react";
import { load, save } from "@/components/bridge-design/storage";
import site from "@/components/site/Site.module.css";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { nameIsAllowed } from "@/lib/table/names";
import { cleanName, MAX_NAME } from "@/lib/table/protocol";
import css from "./Tables.module.css";

const NAME_KEY = "bridge.name";
export const savedName = () => cleanName(load(NAME_KEY) ?? "");

type Pending = { action: string; run: ((name: string) => void) | null };

/**
 * The player's name, asked for only when it is first needed. `withName` runs
 * something that needs one, asking first if there is none; `action` is what the
 * button then says, so that it finishes what the player began. `dialog` must be
 * on the page.
 */
export function usePlayerName() {
  const [name, setName] = React.useState(savedName);
  const [pending, setPending] = React.useState<Pending | null>(null);

  const withName = (action: string, run: (name: string) => void) =>
    name ? run(name) : setPending({ action, run });
  const changeName = () => setPending({ action: "Save name", run: null });
  const finish = (chosen: string) => {
    save(NAME_KEY, chosen);
    setName(chosen);
    setPending(null);
    pending?.run?.(chosen);
  };
  const dialog = (
    <Dialog open={pending !== null} onOpenChange={(open) => !open && setPending(null)}>
      <DialogContent className="max-w-md p-6">
        {pending && <NameForm name={name} action={pending.action} onDone={finish} />}
      </DialogContent>
    </Dialog>
  );
  return { name, withName, changeName, dialog };
}

function NameForm({
  name,
  action,
  onDone,
}: {
  name: string;
  action: string;
  onDone: (name: string) => void;
}) {
  const [text, setText] = React.useState(name);
  const [wrong, setWrong] = React.useState<string | null>(null);
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const chosen = cleanName(text);
    if (!chosen) setWrong("Enter a name first.");
    else if (!nameIsAllowed(chosen)) setWrong("Please choose another name.");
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
