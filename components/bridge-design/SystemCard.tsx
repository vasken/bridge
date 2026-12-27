"use client";

// The player's own bidding system, filled in like the convention card partners carry.
import * as DialogPrimitive from "@radix-ui/react-dialog";
import * as React from "react";
import { Dialog, DialogOverlay, DialogPortal } from "@/components/ui/dialog";
import { CallCard } from "./Bidding";
import {
  agreementsOf,
  change,
  rangeLimits,
  rebase,
  STANDARD,
  STANDARD_SYSTEMS,
  strongNtFloor,
  type AgreementId,
  type Agreements,
  type BridgeSystem,
  type CustomSystem,
  type PointRange,
} from "./custom-system";
import css from "./SystemCard.module.css";

type SwitchId = {
  [K in AgreementId]: Agreements[K] extends boolean ? K : never;
}[AgreementId];

/** What each convention is called, and what happens at the table with it and without it. */
const CONVENTIONS: Record<SwitchId, { name: string; on: string; off: string }> = {
  stayman: {
    name: "Stayman",
    on: "2♣ over 1NT asks for a four-card major.",
    off: "No bid asks for a four-card major.",
  },
  transfers: {
    name: "Transfers",
    on: "Over 1NT, 2♦ shows hearts and 2♥ shows spades.",
    off: "Over 1NT, 2♥ and 2♠ are to play. 3♥ and 3♠ force to game.",
  },
  jacoby2nt: {
    name: "Jacoby 2NT",
    on: "2NT over 1♥ or 1♠ is a raise that forces to game.",
    off: "2NT over 1♥ or 1♠ is natural, 11–12 points.",
  },
  bergen: {
    name: "Bergen raises",
    on: "3♣ and 3♦ over 1♥ or 1♠ raise with four-card support.",
    off: "3♣ and 3♦ over 1♥ or 1♠ show the suit bid.",
  },
  drury: {
    name: "Drury",
    on: "After passing first, 2♣ over 1♥ or 1♠ shows a good raise.",
    off: "After passing first, 2♣ over 1♥ or 1♠ has no special meaning.",
  },
  invertedMinors: {
    name: "Inverted minors",
    on: "2♣ over 1♣ and 2♦ over 1♦ are strong. The raise to three is weak.",
    off: "2♣ over 1♣ and 2♦ over 1♦ show 6–9. The raise to three invites.",
  },
  michaels: {
    name: "Michaels",
    on: "Bidding their suit shows two suits, five cards or more in each.",
    off: "With two suits, overcall in one of them.",
  },
  negativeDoubles: {
    name: "Negative doubles",
    on: "When they overcall partner, double shows the unbid suits.",
    off: "When they overcall partner, double does not show the unbid suits.",
  },
};

const span = ([min, max]: PointRange) => (min === max ? `${min}` : `${min}–${max}`);

export function SystemCard({
  system,
  onChange,
  onClose,
}: {
  system: CustomSystem;
  onChange: (system: CustomSystem) => void;
  onClose: () => void;
}) {
  const { base } = system;
  const agreements = agreementsOf(system);
  const strong = agreements.twos === "strong";
  const set = <K extends AgreementId>(id: K, value: Agreements[K]) =>
    onChange(change(system, id, value));
  /** What the standard system says, where this one differs. */
  const instead = (id: AgreementId, standard: string) =>
    id in system.changes ? `${base}: ${standard}` : null;

  const range = (id: "oneNt" | "twoNt", level: 1 | 2) => (
    <RangeRow
      name={`${level}NT opening`}
      level={level}
      value={agreements[id]}
      limits={rangeLimits(system, id)}
      instead={instead(id, `${span(STANDARD[base][id])} points`)}
      onChange={(value) => set(id, value)}
    />
  );
  const convention = (id: SwitchId) => {
    const { name, on, off } = CONVENTIONS[id];
    const played = agreements[id];
    return (
      <Row name={name} says={played ? on : off} instead={id in system.changes ? `${base} ${played ? "does not play" : "plays"} this.` : null}>
        <button
          type="button"
          role="switch"
          aria-checked={played}
          aria-label={name}
          className={css.switch}
          onClick={() => set(id, !played)}
        />
      </Row>
    );
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogPortal>
        <DialogOverlay />
        <DialogPrimitive.Content className={css.dialog} aria-describedby={undefined}>
          <header className={css.head}>
            <DialogPrimitive.Title className={css.title}>Your system</DialogPrimitive.Title>
            <DialogPrimitive.Close className={css.done}>Done</DialogPrimitive.Close>
          </header>
          <div className={css.scroll}>
            <div className={css.base}>
              Based on
              <Choice
                name="Based on"
                options={STANDARD_SYSTEMS.map((value) => ({ value, label: value }))}
                value={base}
                onChange={(value: BridgeSystem) => onChange(rebase(system, value))}
              />
              <p>Partner plays this too. The opponents play {base}.</p>
            </div>
            <div className={css.card}>
              <div className={css.panel}>
                <Section name="Notrump">
                  {range("oneNt", 1)}
                  {strong ? (
                    <Row
                      name="2NT opening"
                      call={<CallCard bid={{ kind: "bid", level: 2, denom: "N" }} />}
                      says="Every balanced hand too strong for 1NT."
                      instead={`${base}: ${span(STANDARD[base].twoNt)} points`}
                    >
                      <output className={`${css.value} ${css.inked}`}>
                        {strongNtFloor(agreements)}+
                      </output>
                    </Row>
                  ) : (
                    range("twoNt", 2)
                  )}
                  {convention("stayman")}
                  {convention("transfers")}
                </Section>
                <Section name="Openings">
                  <Row
                    name="1♥ and 1♠"
                    says={`Show at least ${agreements.majors === 5 ? "five" : "four"} cards.`}
                    instead={instead("majors", "five cards")}
                  >
                    <Choice
                      name="Cards in a major"
                      options={[
                        { value: 5, label: "Five" },
                        { value: 4, label: "Four" },
                      ]}
                      value={agreements.majors}
                      onChange={(value) => set("majors", value)}
                    />
                  </Row>
                  <Row
                    name="Opening twos"
                    says={
                      strong
                        ? "2♣ 2♦ 2♥ 2♠ show a long suit and about eight tricks, or 22+ points. Partner must answer."
                        : "2♦ 2♥ 2♠ show a six-card suit and a weak hand. 2♣ is any very strong hand."
                    }
                    instead={instead("twos", "weak")}
                  >
                    <Choice
                      name="Opening twos"
                      options={[
                        { value: "weak", label: "Weak" },
                        { value: "strong", label: "Strong" },
                      ]}
                      value={agreements.twos}
                      onChange={(value) => set("twos", value)}
                    />
                  </Row>
                </Section>
              </div>
              <div className={css.panel}>
                <Section name="Raising partner">
                  {convention("jacoby2nt")}
                  {convention("bergen")}
                  {convention("drury")}
                  {convention("invertedMinors")}
                </Section>
                <Section name="When both sides bid">
                  {convention("michaels")}
                  {convention("negativeDoubles")}
                </Section>
              </div>
            </div>
            <footer className={css.foot}>
              <p>Changes are used from the next deal.</p>
              <button
                type="button"
                className={css.reset}
                disabled={Object.keys(system.changes).length === 0}
                onClick={() => onChange({ base, changes: {} })}
              >
                Reset to {base}
              </button>
            </footer>
          </div>
        </DialogPrimitive.Content>
      </DialogPortal>
    </Dialog>
  );
}

function Section({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <section className={css.section}>
      <h3>{name}</h3>
      {children}
    </section>
  );
}

/** One agreement. Where it differs from the standard system the name is inked in. */
function Row({
  name,
  call,
  says,
  instead,
  children,
}: {
  name: string;
  call?: React.ReactNode;
  says: string;
  instead: string | null;
  children: React.ReactNode;
}) {
  return (
    <div className={`${css.row} ${instead ? css.changed : ""}`}>
      <div className={css.name}>{call ?? <Suits text={name} />}</div>
      <div className={css.control}>{children}</div>
      <p className={css.says}>
        <Suits text={says} />
        {instead && <span className={css.instead}>{instead}</span>}
      </p>
    </div>
  );
}

function RangeRow({
  name,
  level,
  value,
  limits,
  instead,
  onChange,
}: {
  name: string;
  level: 1 | 2;
  value: PointRange;
  limits: [PointRange, PointRange];
  instead: string | null;
  onChange: (value: PointRange) => void;
}) {
  const end = (i: 0 | 1) => {
    const [least, most] = limits[i];
    const step = (by: 1 | -1) => onChange(i === 0 ? [value[0] + by, value[1]] : [value[0], value[1] + by]);
    const which = i === 0 ? "least" : "most";
    return (
      <span role="group" aria-label={`${name}, ${which} points`} className={css.stepper}>
        <button
          type="button"
          aria-label="One fewer"
          aria-disabled={value[i] <= least}
          onClick={() => value[i] > least && step(-1)}
        >
          −
        </button>
        <output className={`${css.value} ${instead ? css.inked : ""}`}>{value[i]}</output>
        <button
          type="button"
          aria-label="One more"
          aria-disabled={value[i] >= most}
          onClick={() => value[i] < most && step(1)}
        >
          +
        </button>
      </span>
    );
  };
  return (
    <Row
      name={name}
      call={<CallCard bid={{ kind: "bid", level, denom: "N" }} />}
      says={`Balanced, ${span(value)} points.`}
      instead={instead}
    >
      <span className={css.range}>
        {end(0)}
        <span aria-hidden>–</span>
        {end(1)}
      </span>
    </Row>
  );
}

function Choice<T extends string | number>({
  name,
  options,
  value,
  onChange,
}: {
  name: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <span role="group" aria-label={name} className={css.choice}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </span>
  );
}

/** Text with its red suits in red. */
const Suits = ({ text }: { text: string }) =>
  text.split(/([♥♦])/).map((part, i) =>
    i % 2 ? (
      <span key={i} className={css.red}>
        {part}
      </span>
    ) : (
      part
    ),
  );
