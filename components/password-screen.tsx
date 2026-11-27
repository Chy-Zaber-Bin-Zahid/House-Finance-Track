"use client";

import { useId, useState, type FormEvent } from "react";
import { useMe } from "@/components/hooks";
import { Button, Card, Field, Label, Notice, PageHeading } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { MIN_PASSWORD_LENGTH } from "@/lib/limits";

/**
 * Where anyone signed in changes their own password.
 *
 * The server side has existed since accounts did; this is the screen the
 * README always told the owner to use. Changing OWNER_PASSWORD on the host
 * does nothing once the owner exists — this is the only way to change it.
 */
export function PasswordScreen() {
  const ids = useId();
  const { data } = useMe();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setDone(false);

    /* The server checks the length too; saying so here saves a round trip. */
    if (next.length < MIN_PASSWORD_LENGTH) {
      setError(`Choose a password of at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }
    if (next !== again) {
      setError("The two new passwords are not the same.");
      return;
    }
    if (next === current) {
      setError("That is the password you have now. Choose a new one.");
      return;
    }

    setBusy(true);
    try {
      await api("/api/account/password", { method: "POST", body: JSON.stringify({ current, next }) });
      setDone(true);
      setCurrent("");
      setNext("");
      setAgain("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "That did not work. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Change password">
      <PageHeading
        title="Change password"
        subtitle={data?.actor ? `For ${data.actor.email}.` : "For your account."}
      />

      <Card className="max-w-[460px] px-[22px] pt-5 pb-[22px]">
        <form onSubmit={submit} className="flex flex-col gap-[13px]">
          <div>
            <Label htmlFor={`${ids}-current`}>Current password</Label>
            <Field
              id={`${ids}-current`}
              type="password"
              autoComplete="current-password"
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
              required
            />
          </div>
          <div>
            <Label htmlFor={`${ids}-next`}>New password</Label>
            <Field
              id={`${ids}-next`}
              type="password"
              autoComplete="new-password"
              value={next}
              placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`}
              onChange={(e) => setNext(e.target.value)}
              required
            />
          </div>
          <div>
            <Label htmlFor={`${ids}-again`}>New password again</Label>
            <Field
              id={`${ids}-again`}
              type="password"
              autoComplete="new-password"
              value={again}
              onChange={(e) => setAgain(e.target.value)}
              required
            />
          </div>

          {error ? <Notice tone="error">{error}</Notice> : null}
          {done ? (
            <Notice tone="success">
              Password changed. You are still signed in here; any other device signed in to this
              account has been signed out.
            </Notice>
          ) : null}

          <div>
            <Button type="submit" variant="primary" disabled={busy}>
              {busy ? "Changing…" : "Change password"}
            </Button>
          </div>
        </form>
      </Card>
    </section>
  );
}
