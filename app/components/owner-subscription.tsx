"use client";
import type { FormEvent, ReactNode } from "react";
import {
  calendarDate,
  nextRenewal,
  subscriptionPrice,
  type Subscription,
} from "../../lib/subscription";
import { Field, Modal } from "./modal";

type Props = {
  company: { id: string; name: string; subscription: Subscription | null };
  busy: boolean;
  error: string;
  close: () => void;
  save: (path: string, body: object, notice: string) => Promise<void>;
};

function Dialog({
  title,
  action,
  busy,
  error,
  close,
  submit,
  children,
}: Pick<Props, "busy" | "error" | "close"> & {
  title: string;
  action: string;
  submit: (event: FormEvent<HTMLFormElement>) => void;
  children: ReactNode;
}) {
  return (
    <Modal
      title={title}
      close={() => {
        if (!busy) close();
      }}
    >
      <form onSubmit={submit}>
        <div className="owner-modal-body">
          {children}
          {error && (
            <p role="alert" className="message error">
              {error}
            </p>
          )}
        </div>
        <footer className="modal-footer">
          <button className="button primary" disabled={busy}>
            {busy ? "Saving…" : action}
          </button>
        </footer>
      </form>
    </Modal>
  );
}

export function SubscriptionDialog({ company, save, ...dialog }: Props) {
  const current = company.subscription;
  return (
    <Dialog
      {...dialog}
      title={`Subscription: ${company.name}`}
      action="Save subscription"
      submit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        void save(
          `/owner/companies/${company.id}/subscription`,
          {
            ...Object.fromEntries(form),
            price: Number(form.get("price")),
            currency: String(form.get("currency")).trim().toUpperCase(),
          },
          "Subscription saved.",
        );
      }}
    >
      <div className="form-grid">
        <Field label="Plan">
          <input
            name="plan"
            required
            maxLength={120}
            defaultValue={current?.plan}
          />
        </Field>
        <Field label="Status">
          <select name="status" defaultValue={current?.status ?? "trial"}>
            <option value="trial">Trial</option>
            <option value="active">Active</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </Field>
        <Field label="Price per period">
          <input
            name="price"
            type="number"
            min={0}
            max={1000000000}
            step="0.01"
            required
            defaultValue={current?.price}
          />
        </Field>
        <Field label="Currency">
          <input
            name="currency"
            required
            pattern="[A-Za-z]{3}"
            maxLength={3}
            defaultValue={current?.currency ?? "EGP"}
          />
        </Field>
        <Field label="Billing period">
          <select
            name="billingPeriod"
            defaultValue={current?.billingPeriod ?? "monthly"}
          >
            <option value="monthly">Monthly</option>
            <option value="yearly">Yearly</option>
          </select>
        </Field>
        <Field label="Start date">
          <input
            name="startedOn"
            type="date"
            required
            defaultValue={current?.startedOn}
          />
        </Field>
        <Field label="Next renewal or trial end">
          <input
            name="renewsOn"
            type="date"
            required
            defaultValue={current?.renewsOn}
          />
        </Field>
      </div>
      <p>
        This does not change the company&apos;s access or limits. Suspend the
        company separately if you need to stop access.
      </p>
      <Field label="Reason">
        <textarea name="reason" minLength={5} maxLength={500} required />
      </Field>
    </Dialog>
  );
}

export function PaymentDialog({
  company,
  subscription,
  save,
  ...dialog
}: Props & { subscription: Subscription }) {
  return (
    <Dialog
      {...dialog}
      title={`Record payment: ${company.name}`}
      action="Record payment"
      submit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        void save(
          `/owner/companies/${company.id}/subscription-payment`,
          Object.fromEntries(form),
          "Payment recorded and renewal date updated.",
        );
      }}
    >
      <p>
        {subscription.plan}, {subscriptionPrice(subscription)}. Current renewal
        date: {calendarDate(subscription.renewsOn)}. Record this after you have
        received the money; nothing is charged here.
      </p>
      <Field label="Next renewal">
        <input
          name="renewsOn"
          type="date"
          required
          min={subscription.renewsOn}
          defaultValue={nextRenewal(subscription)}
        />
      </Field>
      <Field label="Payment reference or note">
        <textarea name="reason" minLength={5} maxLength={500} required />
      </Field>
    </Dialog>
  );
}
