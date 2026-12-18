"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

export type ReceiptListItem = {
  id: string;
  filename: string;
  uploaded: string;
  submittedBy: string;
  processed: boolean;
  vendor: string;
  status: { label: string; className: string; reason: string };
};

const PROCESSED_HINT = "Processed — mark it unprocessed on its review page to delete it";

export function ReceiptList({ receipts }: { receipts: ReceiptListItem[] }) {
  const router = useRouter();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  /** Ids awaiting a second click to confirm; `null` when nothing is pending. */
  const [confirming, setConfirming] = useState<string[] | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const [error, setError] = useState("");

  const busy = deleting || refreshing;
  const deletable = receipts.filter((r) => !r.processed).map((r) => r.id);
  // Drop ids that have since been deleted or marked processed.
  const chosen = deletable.filter((id) => selected.has(id));
  const allChosen = deletable.length > 0 && chosen.length === deletable.length;

  function toggle(id: string) {
    setConfirming(null);
    setSelected((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  function toggleAll() {
    setConfirming(null);
    setSelected(allChosen ? new Set() : new Set(deletable));
  }

  async function remove(ids: string[]) {
    setDeleting(true);
    setError("");
    const failures: string[] = [];
    // One at a time: the list is at most 200 rows.
    for (const id of ids) {
      try {
        const res = await fetch(`/api/receipts/${id}`, { method: "DELETE" });
        // 404 means it is already gone, which is what was asked for.
        if (!res.ok && res.status !== 404) {
          const body = await res.json().catch(() => ({}));
          failures.push(body.error || `Delete failed (${res.status})`);
        }
      } catch {
        failures.push("Couldn't reach the server.");
      }
    }
    if (failures.length > 0) {
      setError(`${failures.length} of ${ids.length} not deleted: ${failures[0]}`);
    }
    setConfirming(null);
    setDeleting(false);
    startRefresh(() => router.refresh());
  }

  return (
    <>
      <div className="sticky top-0 z-10 mb-3 flex min-h-11 items-center gap-3 bg-background px-3 py-2">
        <label className="flex items-center gap-3 text-sm text-foreground">
          <input
            type="checkbox"
            checked={allChosen}
            onChange={toggleAll}
            disabled={busy || deletable.length === 0}
            className="h-4 w-4 accent-accent"
          />
          {chosen.length > 0 ? `${chosen.length} selected` : "Select all"}
        </label>
        {chosen.length > 0 ? (
          <span className="ml-auto flex items-center gap-3">
            {confirming && confirming.length > 0 && !busy ? (
              <button
                type="button"
                onClick={() => setConfirming(null)}
                className="text-sm text-muted underline-offset-2 hover:underline"
              >
                Cancel
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => (confirming ? remove(chosen) : setConfirming(chosen))}
              disabled={busy}
              className="text-sm font-medium text-danger underline-offset-2 hover:underline disabled:opacity-60"
            >
              {busy
                ? "Deleting…"
                : confirming
                  ? `Permanently delete ${chosen.length}?`
                  : "Delete selected"}
            </button>
          </span>
        ) : null}
      </div>

      {error ? <p className="mb-3 text-center text-sm text-danger">{error}</p> : null}

      <ul className="space-y-3">
        {receipts.map((receipt) => {
          const pending =
            chosen.length === 0 && confirming?.length === 1 && confirming[0] === receipt.id;
          return (
            <li
              key={receipt.id}
              className="flex items-center gap-3 rounded-xl border border-black/10 bg-surface p-3 transition-colors hover:border-accent/40"
            >
              <input
                type="checkbox"
                checked={!receipt.processed && selected.has(receipt.id)}
                onChange={() => toggle(receipt.id)}
                disabled={busy || receipt.processed}
                title={receipt.processed ? PROCESSED_HINT : undefined}
                aria-label={`Select ${receipt.filename}, uploaded ${receipt.uploaded}`}
                className="h-4 w-4 shrink-0 accent-accent disabled:opacity-30"
              />
              <Link
                href={`/review/${receipt.id}`}
                className="flex min-w-0 flex-1 items-center gap-3"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`/api/receipts/${receipt.id}/image`}
                  alt=""
                  className="h-16 w-16 shrink-0 rounded-lg object-cover"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-foreground">
                    {receipt.filename}
                  </p>
                  <p className="mt-0.5 text-xs text-muted">
                    {receipt.uploaded} · {receipt.submittedBy}
                  </p>
                  <span
                    className={`mt-1.5 inline-block rounded-full px-2 py-0.5 text-xs font-medium ${receipt.status.className}`}
                  >
                    {receipt.status.label}
                  </span>
                  {receipt.status.reason ? (
                    <p className="mt-1 truncate text-xs text-danger">{receipt.status.reason}</p>
                  ) : null}
                </div>
                {receipt.vendor ? (
                  <span className="max-w-[35%] shrink-0 truncate text-right text-sm font-medium text-foreground">
                    {receipt.vendor}
                  </span>
                ) : null}
              </Link>
              {!receipt.processed ? (
                <button
                  type="button"
                  // A single-row delete clears any selection, so the two
                  // confirmations can't be pending at once.
                  onClick={() => {
                    if (pending) {
                      remove([receipt.id]);
                    } else {
                      setSelected(new Set());
                      setConfirming([receipt.id]);
                    }
                  }}
                  onBlur={() => {
                    if (pending) setConfirming(null);
                  }}
                  disabled={busy}
                  className="shrink-0 text-sm font-medium text-danger underline-offset-2 hover:underline disabled:opacity-60"
                >
                  {pending ? "Confirm?" : "Delete"}
                </button>
              ) : null}
            </li>
          );
        })}
      </ul>
    </>
  );
}
