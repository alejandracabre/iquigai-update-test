"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { dismissDuplicate, mergeDuplicates, undoDuplicateMerge } from "@/app/actions/duplicates";
import { usePipelineLabels } from "@/components/PipelineProvider";
import type { Pipeline } from "@/lib/constants";
import { closedLeadChoice, fieldConflicts, type DuplicateGroup, type FieldConflict } from "@/lib/duplicates";
import { displayCompany } from "@/lib/card-links";
import type { BoardCard } from "@/lib/board";

export function Duplicates({
  records,
  groups,
  open,
  reviewId,
  onCloseReview,
  onRemove,
  onDismissed,
}: {
  records: BoardCard[];
  groups: DuplicateGroup[];
  open: boolean;
  reviewId: string | null;
  onCloseReview: () => void;
  onRemove: (id: string) => void;
  onDismissed: (key: string) => void;
}) {
  const labels = usePipelineLabels();
  const [groupId, setGroupId] = useState<string | null>(null);
  const [undo, setUndo] = useState<{ logId: string; keepName: string; dropName: string } | null>(null);
  const reviewed = groups.find((item) => item.members.some((member) => member.id === reviewId)) ?? null;
  const group = reviewed ?? groups.find((item) => item.id === groupId) ?? null;

  useEffect(() => {
    if (!undo) return;
    const timer = window.setTimeout(() => setUndo(null), 30_000);
    return () => window.clearTimeout(timer);
  }, [undo]);

  return (
    <>
      {open ? (
        <section className="rounded-lg border border-line bg-card p-3">
          <h2 className="text-sm font-semibold">Duplicates</h2>
          {groups.length === 0 ? <p className="mt-2 text-sm text-ink-muted">No duplicate groups.</p> : null}
          <ul className="mt-2 flex flex-col gap-3">
            {groups.map((item) => (
              <li key={item.id} className="text-sm">
                <p className="font-semibold">{item.members.map((member) => member.company || member.name).filter((name, index, names) => names.indexOf(name) === index).join(", ")}</p>
                <p className="text-xs text-ink-muted">{item.reasons.join(" · ")}{item.crossPipeline ? " · Different pipelines" : ""}</p>
                <ul className="mt-1">
                  {item.members.map((member) => (
                    <li key={member.id}>
                      {member.company || member.name} · {member.stage}
                      {item.crossPipeline ? ` · ${pipelineLabel(member.pipeline, labels)}` : ""}
                    </li>
                  ))}
                </ul>
                <button type="button" className="mt-1 text-sm text-accent" onClick={() => setGroupId(item.id)}>
                  Review merge
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {group ? (
        <MergeDialog
          records={records}
          members={group.members}
          crossPipeline={group.crossPipeline}
          onClose={() => {
            setGroupId(null);
            onCloseReview();
          }}
          onMerged={(result) => {
            onRemove(result.dropId);
            setUndo(result);
            setGroupId(null);
            onCloseReview();
          }}
          onDismissed={(key) => {
            onDismissed(key);
            setGroupId(null);
            onCloseReview();
          }}
        />
      ) : null}
      {undo ? (
        <div className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-lg bg-ink px-4 py-2 text-sm text-card">
          <span>Merged {undo.dropName} into {undo.keepName}.</span>
          <UndoButton logId={undo.logId} onDone={() => setUndo(null)} />
        </div>
      ) : null}
    </>
  );
}

function UndoButton({ logId, onDone }: { logId: string; onDone: () => void }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        className="font-semibold"
        onClick={() => {
          void undoDuplicateMerge(logId)
            .then(() => {
              router.refresh();
              onDone();
            })
            .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Couldn't undo that merge."));
        }}
      >
        Undo
      </button>
      {error ? <span>{error}</span> : null}
    </>
  );
}

function MergeDialog({
  records,
  members,
  crossPipeline,
  onClose,
  onMerged,
  onDismissed,
}: {
  records: BoardCard[];
  members: { id: string; company: string | null; name: string; stage: string; pipeline: string; updatedAt: string }[];
  crossPipeline: boolean;
  onClose: () => void;
  onMerged: (result: { logId: string; keepId: string; dropId: string; keepName: string; dropName: string }) => void;
  onDismissed: (key: string) => void;
}) {
  const router = useRouter();
  const prompt = closedLeadChoice(
    members.map((member) => ({
      id: member.id,
      stage: member.stage,
      openPmRoles: records.find((card) => card.id === member.id)?.openPmRoles ?? null,
    })),
  );
  const [reopen, setReopen] = useState<boolean | null>(prompt ? null : false);
  const [keepId, setKeepId] = useState(prompt ? "" : (members[0]?.id ?? ""));
  const [dropId, setDropId] = useState(prompt ? "" : (members.find((member) => member.id !== members[0]?.id)?.id ?? ""));
  const keep = records.find((card) => card.id === keepId);
  const drop = records.find((card) => card.id === dropId);
  const initial = keep && drop ? fieldConflicts(keep, drop, keep.updatedAt, drop.updatedAt) : [];
  const [choices, setChoices] = useState<FieldConflict[]>(initial);
  const [choiceKeep, setChoiceKeep] = useState(keep);
  const [choiceDrop, setChoiceDrop] = useState(drop);
  const [confirmed, setConfirmed] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (keep && drop && (keep !== choiceKeep || drop !== choiceDrop)) {
    setChoiceKeep(keep);
    setChoiceDrop(drop);
    setChoices(fieldConflicts(keep, drop, keep.updatedAt, drop.updatedAt));
  }

  function chooseReopen(next: boolean) {
    if (!prompt) return;
    setReopen(next);
    setKeepId(next ? prompt.leadId : prompt.closedId);
    setDropId(next ? prompt.closedId : prompt.leadId);
  }

  async function dismiss() {
    const left = keep?.id ?? prompt?.closedId;
    const right = drop?.id ?? prompt?.leadId;
    if (!left || !right) return;
    setPending(true);
    setError(null);
    try {
      const key = await dismissDuplicate(left, right);
      onDismissed(key);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Couldn't save that.");
      setPending(false);
    }
  }

  async function merge() {
    if (!keep || !drop) return;
    setPending(true);
    setError(null);
    try {
      const result = await mergeDuplicates({
        keepId: keep.id,
        dropId: drop.id,
        choices: choices.map((choice) => ({ field: choice.field, use: choice.use })),
        allowCrossPipeline: crossPipeline && confirmed,
        reopen: reopen === true,
      });
      router.refresh();
      onMerged(result);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Couldn't merge those cards.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 p-4 sm:items-center">
      <div role="dialog" aria-modal="true" className="max-h-[85dvh] w-full max-w-3xl overflow-y-auto rounded-lg border border-line bg-card p-4 shadow-paper">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold">Merge cards</h2>
          <button type="button" className="text-sm text-ink-muted" onClick={onClose}>
            Close
          </button>
        </div>
        {prompt && reopen === null ? (
          <div className="mt-3 flex flex-col gap-2">
            <p className="text-sm">Reopen as Lead with the new roles, or keep it closed?</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="cursor-pointer rounded-lg border border-line px-3 py-1.5 text-sm" onClick={() => chooseReopen(true)}>
                Reopen as Lead
              </button>
              <button type="button" className="cursor-pointer rounded-lg border border-line px-3 py-1.5 text-sm" onClick={() => chooseReopen(false)}>
                Keep it closed
              </button>
            </div>
          </div>
        ) : null}
        {keepId && dropId ? (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="text-sm">
            Card that stays
            <select className="mt-1 w-full rounded-lg border border-line px-2 py-1.5" value={keepId} onChange={(event) => setKeepId(event.target.value)}>
              {members.map((member) => (
                <option key={member.id} value={member.id}>
                  {labelOf(records, member)}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            Card to fold in
            <select className="mt-1 w-full rounded-lg border border-line px-2 py-1.5" value={dropId} onChange={(event) => setDropId(event.target.value)}>
              {members.filter((member) => member.id !== keepId).map((member) => (
                <option key={member.id} value={member.id}>
                  {labelOf(records, member)}
                </option>
              ))}
            </select>
          </label>
        </div>
        ) : null}
        <p className="mt-3 text-sm text-ink-muted">
          {reopen
            ? "Reopening keeps the full history on the Lead card and logs \"Reopened: new roles found\"."
            : "The card that stays defaults to the one furthest along. Journey steps, touches, interviews, roles, contacts, notes, Gmail threads, and match scores are combined. The other name is kept as an alias."}
        </p>
        {choices.length ? (
          <ul className="mt-3 flex flex-col gap-3">
            {choices.map((choice) => (
              <li key={choice.field} className="text-sm">
                <p className="font-semibold">{choice.label}</p>
                <div className="mt-1 grid gap-2 sm:grid-cols-2">
                  <Choice side="keep" choice={choice} onPick={(use) => setChoices((current) => current.map((item) => (item.field === choice.field ? { ...item, use } : item)))} />
                  <Choice side="drop" choice={choice} onPick={(use) => setChoices((current) => current.map((item) => (item.field === choice.field ? { ...item, use } : item)))} />
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-ink-muted">No conflicting fields. Empty fields are filled from the other card.</p>
        )}
        {crossPipeline ? (
          <label className="mt-3 flex items-start gap-2 text-sm">
            <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
            These cards are in different pipelines. Merge them only if they are the same company.
          </label>
        ) : null}
        {error ? <p className="mt-2 text-sm text-accent-warm">{error}</p> : null}
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            className="rounded-lg bg-accent px-3 py-1.5 text-sm font-semibold text-on-accent disabled:opacity-60"
            disabled={pending || keepId === dropId || (crossPipeline && !confirmed)}
            onClick={() => void merge()}
          >
            {pending ? "Merging..." : "Merge"}
          </button>
          <button
            type="button"
            className="rounded-lg border border-line px-3 py-1.5 text-sm disabled:opacity-60"
            disabled={pending || keepId === dropId}
            onClick={() => void dismiss()}
          >
            Not a duplicate
          </button>
        </div>
      </div>
    </div>
  );
}

function Choice({
  side,
  choice,
  onPick,
}: {
  side: "keep" | "drop";
  choice: FieldConflict;
  onPick: (use: "keep" | "drop") => void;
}) {
  const value = side === "keep" ? choice.keep : choice.drop;
  return (
    <label className="flex items-start gap-2 rounded-lg border border-line p-2">
      <input type="radio" name={choice.field} checked={choice.use === side} onChange={() => onPick(side)} />
      <span className="min-w-0 break-words">{value}</span>
    </label>
  );
}

function pipelineLabel(pipeline: string, labels: Record<Pipeline, string>): string {
  return pipeline === "job" || pipeline === "fractional" ? labels[pipeline] : pipeline;
}

function labelOf(records: BoardCard[], member: { id: string; company: string | null; name: string; stage: string }): string {
  const card = records.find((item) => item.id === member.id);
  const title = card ? displayCompany(card).title : member.company || member.name;
  return `${title} · ${member.stage}`;
}
