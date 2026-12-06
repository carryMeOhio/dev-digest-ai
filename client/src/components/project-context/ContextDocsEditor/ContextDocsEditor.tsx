/* ContextDocsEditor — shared attach/reorder UI for an agent's or a skill's
   project-context docs. Totals are derived locally from the doc list, so a
   toggle updates them with no network call (NFR-3). The list autosaves; a
   failed save restores the last persisted list (AC-30). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Checkbox, Icon } from "@devdigest/ui";
import type { ContextDocList, ContextInheritedDoc } from "@devdigest/shared";
import { moveRow } from "@/lib/reorder";
import { CategoryChip } from "../CategoryChip";
import { DocPreview } from "../DocPreview";
import {
  attachedCount,
  budgetPlan,
  displayTotal,
  effectiveDocs,
  filterByPath,
  orderRows,
  usableTokens,
} from "../helpers";
import { s } from "../styles";

export interface ContextDocsEditorProps {
  repoId: string;
  docs: ContextDocList;
  /** Persisted direct attachments, in order. */
  attached: string[];
  inherited: ContextInheritedDoc[];
  budget: number;
  onSave: (paths: string[]) => Promise<unknown>;
  variant: "agent" | "skill";
  title?: React.ReactNode;
  /** Explanatory note rendered under the header. */
  note?: React.ReactNode;
  /** Extra content rendered after the list (e.g. "Serializes as"). */
  footer?: React.ReactNode;
}

export function ContextDocsEditor({
  repoId,
  docs,
  attached: persisted,
  inherited,
  budget,
  onSave,
  variant,
  title,
  note,
  footer,
}: ContextDocsEditorProps) {
  const t = useTranslations("context");

  const [attached, setAttached] = React.useState<string[]>(persisted);
  const [search, setSearch] = React.useState("");
  const [error, setError] = React.useState(false);
  const [previewPath, setPreviewPath] = React.useState<string | null>(null);
  const [dragIndex, setDragIndex] = React.useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = React.useState<number | null>(null);

  // Follow the server whenever the persisted list changes (save, refetch).
  const persistedKey = persisted.join("\n");
  const persistedRef = React.useRef(persisted);
  persistedRef.current = persisted;
  React.useEffect(() => {
    setAttached(persistedRef.current);
  }, [persistedKey]);

  const commit = (next: string[]) => {
    setAttached(next);
    setError(false);
    onSave(next).catch(() => {
      setAttached(persistedRef.current);
      setError(true);
    });
  };

  const docMap = React.useMemo(() => new Map(docs.docs.map((d) => [d.path, d])), [docs.docs]);
  const rows = React.useMemo(() => orderRows(docs.docs, attached), [docs.docs, attached]);
  const visible = filterByPath(rows, search);
  const canReorder = search.trim().length === 0;

  const effective = effectiveDocs(attached, inherited);
  const plan = budgetPlan(
    effective.map((e) => ({ path: e.path, tokens: usableTokens(docMap.get(e.path)) })),
    budget,
  );
  const total = displayTotal(plan.docsTotal, docs.heading_tokens, effective.length);
  const inheritedOnly = effective.filter((e) => e.source === "skill");

  const toggle = (path: string, isAttached: boolean) =>
    commit(isAttached ? attached.filter((p) => p !== path) : [...attached, path]);

  const move = (from: number, to: number) => commit(moveRow(attached, from, to));

  const attachedBadge =
    variant === "skill"
      ? t("editor.attachedN", { attached: attached.length })
      : t("editor.attachedXofY", {
          attached: attachedCount(attached, docs.docs),
          total: docs.docs.length,
        });

  return (
    <div style={s.wrap}>
      <div style={s.header}>
        {title && <h2 style={s.h2}>{title}</h2>}
        <Badge color="var(--accent)">{attachedBadge}</Badge>
        <Badge>{t("editor.tokens", { tokens: total })}</Badge>
        <div style={s.search}>
          <Icon.Search size={13} style={{ color: "var(--text-muted)" }} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("editor.filterPlaceholder")}
            aria-label={t("editor.filterPlaceholder")}
            style={s.searchInput}
          />
        </div>
      </div>

      {note && <p style={s.hint}>{note}</p>}
      <p style={s.hint}>{t("editor.orderHint")}</p>

      {plan.over && (
        <div style={s.warning} role="status">
          <Icon.AlertTriangle size={14} />
          {t("editor.overBudget", { total, budget })}
        </div>
      )}
      {error && (
        <div style={s.error} role="alert">
          {t("editor.saveError")}
        </div>
      )}

      {docs.docs.length === 0 && attached.length === 0 && <p style={s.hint}>{t("editor.noDocs")}</p>}
      {visible.length === 0 && rows.length > 0 && <p style={s.hint}>{t("editor.noMatches")}</p>}

      <div style={s.list}>
        {visible.map((row) => {
          const attachedIndex = attached.indexOf(row.path);
          const doc = row.doc;
          const tokens = usableTokens(doc);
          return (
            <div
              key={row.path}
              draggable={canReorder && row.attached}
              onDragStart={() => row.attached && setDragIndex(attachedIndex)}
              onDragOver={(e) => {
                if (!canReorder || dragIndex === null || !row.attached) return;
                e.preventDefault();
                setDragOverIndex(attachedIndex);
              }}
              onDrop={(e) => {
                if (!canReorder || dragIndex === null || !row.attached) return;
                e.preventDefault();
                move(dragIndex, attachedIndex);
                setDragIndex(null);
                setDragOverIndex(null);
              }}
              onDragEnd={() => {
                setDragIndex(null);
                setDragOverIndex(null);
              }}
              style={s.row(dragOverIndex === attachedIndex && row.attached, row.attached)}
              data-testid={`doc-row-${row.path}`}
            >
              {canReorder && row.attached && (
                <span style={s.grip} aria-hidden="true">
                  <Icon.GripVertical size={14} />
                </span>
              )}

              <Checkbox
                checked={row.attached}
                onChange={() => toggle(row.path, row.attached)}
                label={<span style={s.path}>{row.path}</span>}
              />

              <span style={s.spacer} />

              {doc && <CategoryChip category={doc.category} />}
              {!doc && <Badge color="var(--warn)">{t("badge.missing")}</Badge>}
              {doc?.status === "too_large" && <Badge color="var(--warn)">{t("badge.tooLarge")}</Badge>}
              {doc?.status === "unreadable" && <Badge color="var(--warn)">{t("badge.unreadable")}</Badge>}
              {tokens != null && <span style={s.meta}>{t("list.tokens", { tokens })}</span>}
              {row.attached && plan.skipped.has(row.path) && (
                <Badge color="var(--warn)" icon="AlertTriangle">
                  {t("badge.skipped")}
                </Badge>
              )}

              <span style={s.actions}>
                {doc && doc.status === "ok" && (
                  <button
                    type="button"
                    onClick={() => setPreviewPath(previewPath === row.path ? null : row.path)}
                    aria-label={t("editor.preview", { path: row.path })}
                    title={t("editor.preview", { path: row.path })}
                    style={s.iconBtn}
                  >
                    <Icon.Eye size={12} />
                  </button>
                )}
                {!doc && (
                  <button
                    type="button"
                    onClick={() => toggle(row.path, true)}
                    aria-label={`${t("editor.remove")}: ${row.path}`}
                    style={s.textBtn}
                  >
                    {t("editor.remove")}
                  </button>
                )}
                {canReorder && row.attached && (
                  <>
                    <button
                      type="button"
                      onClick={() => move(attachedIndex, attachedIndex - 1)}
                      disabled={attachedIndex === 0}
                      aria-label={`${t("editor.moveUp")}: ${row.path}`}
                      title={t("editor.moveUp")}
                      style={s.iconBtn}
                    >
                      <Icon.ArrowUp size={12} />
                    </button>
                    <button
                      type="button"
                      onClick={() => move(attachedIndex, attachedIndex + 1)}
                      disabled={attachedIndex === attached.length - 1}
                      aria-label={`${t("editor.moveDown")}: ${row.path}`}
                      title={t("editor.moveDown")}
                      style={s.iconBtn}
                    >
                      <Icon.ArrowDown size={12} />
                    </button>
                  </>
                )}
              </span>
            </div>
          );
        })}
      </div>

      {inheritedOnly.length > 0 && (
        <>
          <div style={s.groupTitle}>{t("editor.inheritedTitle")}</div>
          <div style={s.list}>
            {inheritedOnly.map((e) => {
              const doc = docMap.get(e.path);
              return (
                <div key={e.path} style={s.row(false, false)} data-testid={`inherited-row-${e.path}`}>
                  <span style={s.path}>{e.path}</span>
                  <span style={s.spacer} />
                  {doc && <CategoryChip category={doc.category} />}
                  {!doc && <Badge color="var(--warn)">{t("badge.missing")}</Badge>}
                  <span style={s.meta}>{t("editor.viaSkill", { skill: e.skillName ?? "" })}</span>
                  {plan.skipped.has(e.path) && (
                    <Badge color="var(--warn)" icon="AlertTriangle">
                      {t("badge.skipped")}
                    </Badge>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}

      {previewPath && (
        <DocPreview
          repoId={repoId}
          path={previewPath}
          header={
            <div style={s.previewHeader}>
              <span style={s.path}>{previewPath}</span>
              <span style={s.spacer} />
              <button type="button" onClick={() => setPreviewPath(null)} style={s.textBtn}>
                {t("preview.close")}
              </button>
            </div>
          }
        />
      )}

      {footer}
    </div>
  );
}
