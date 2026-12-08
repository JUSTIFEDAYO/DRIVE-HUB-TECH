"use client";

import { FormEvent, useState } from "react";

export function PartnerForm() {
  const [status, setStatus] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    setSubmitting(true);
    setStatus("");

    const form = new FormData(event.currentTarget);
    const payload = {
      companyName: String(form.get("companyName") ?? ""),
      contactName: String(form.get("contactName") ?? ""),
      phone: String(form.get("phone") ?? ""),
      email: String(form.get("email") ?? ""),
      city: String(form.get("city") ?? ""),
    };

    try {
      const response = await fetch("/api/partners", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not submit application.");

      setStatus("Application received. The DriveHub fleet desk will review and contact you.");
      formElement.reset();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not submit application.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <div>
        <label className="field-label" htmlFor="companyName">Company name</label>
        <input className="field" id="companyName" name="companyName" required maxLength={160} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="field-label" htmlFor="contactName">Contact name</label>
          <input className="field" id="contactName" name="contactName" required maxLength={120} />
        </div>
        <div>
          <label className="field-label" htmlFor="phone">Phone</label>
          <input className="field" id="phone" name="phone" required maxLength={40} />
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="field-label" htmlFor="email">Email</label>
          <input className="field" id="email" name="email" type="email" required maxLength={254} />
        </div>
        <div>
          <label className="field-label" htmlFor="city">Operating city</label>
          <select className="field" id="city" name="city" required defaultValue="">
            <option value="" disabled>Select city</option>
            <option>Akure</option>
            <option>Ondo City</option>
          </select>
        </div>
      </div>
      <button className="primary-button" type="submit" disabled={submitting}>
        {submitting ? "Submitting..." : "Submit Partner Application"}
      </button>
      {status && <p className="rounded-lg bg-slate-100 px-4 py-3 text-sm font-bold" role="status">{status}</p>}
    </form>
  );
}
