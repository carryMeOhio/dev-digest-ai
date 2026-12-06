/* AttachToMenu — "Attach to…" popover on the Project Context page. Lists every
   agent and skill with a checkbox for whether this doc is attached. Portalled
   to <body> so the page's clipped containers can't hide it; Escape closes. */
"use client";

import React from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import { Button, Checkbox } from "@devdigest/ui";
import { useAgents } from "@/lib/hooks/agents";
import { useSkills } from "@/lib/hooks/skills";
import { useAttachToggle } from "@/lib/hooks/context";
import { useToast } from "@/lib/toast";

export function AttachToMenu({
  repoId,
  path,
  attachedAgentIds,
  attachedSkillIds,
}: {
  repoId: string;
  path: string;
  attachedAgentIds: string[];
  attachedSkillIds: string[];
}) {
  const t = useTranslations("context");
  const toast = useToast();
  const agents = useAgents();
  const skills = useSkills();
  const toggle = useAttachToggle();
  const [open, setOpen] = React.useState(false);
  const [pos, setPos] = React.useState<{ top: number; left: number } | null>(null);
  const btnRef = React.useRef<HTMLSpanElement>(null);

  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const openMenu = () => {
    const r = btnRef.current?.getBoundingClientRect();
    setPos({ top: (r?.bottom ?? 0) + 6, left: Math.max(8, (r?.right ?? 320) - 280) });
    setOpen(true);
  };

  const change = (kind: "agent" | "skill", ownerId: string, attach: boolean) =>
    toggle.mutate(
      { kind, ownerId, repoId, path, attach },
      { onError: () => toast.error(t("attachMenu.error")) },
    );

  const section = (
    label: string,
    kind: "agent" | "skill",
    items: { id: string; name: string }[],
    attachedIds: string[],
  ) => (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <div style={{ fontSize: 11, fontWeight: 600, textTransform: "uppercase", color: "var(--text-muted)" }}>
        {label}
      </div>
      {items.length === 0 && <span style={{ fontSize: 12, color: "var(--text-muted)" }}>{t("attachMenu.none")}</span>}
      {items.map((item) => (
        <Checkbox
          key={item.id}
          checked={attachedIds.includes(item.id)}
          onChange={(v) => change(kind, item.id, v)}
          label={item.name}
        />
      ))}
    </div>
  );

  return (
    <>
      <span ref={btnRef}>
        <Button kind="secondary" size="sm" icon="Plus" onClick={openMenu} aria-haspopup="dialog" aria-expanded={open}>
          {t("attachTo")}
        </Button>
      </span>
      {open &&
        pos &&
        createPortal(
          <>
            <div
              onClick={() => setOpen(false)}
              style={{ position: "fixed", inset: 0, zIndex: 1000 }}
              aria-hidden="true"
            />
            <div
              role="dialog"
              aria-label={t("attachMenu.label", { path })}
              style={{
                position: "fixed",
                top: pos.top,
                left: pos.left,
                width: 280,
                maxHeight: 360,
                overflowY: "auto",
                zIndex: 1001,
                padding: 12,
                display: "flex",
                flexDirection: "column",
                gap: 14,
                borderRadius: 8,
                border: "1px solid var(--border)",
                background: "var(--bg-elevated)",
                boxShadow: "0 8px 24px rgba(0,0,0,.25)",
              }}
            >
              {section(t("attachMenu.agents"), "agent", agents.data ?? [], attachedAgentIds)}
              {section(t("attachMenu.skills"), "skill", skills.data ?? [], attachedSkillIds)}
            </div>
          </>,
          document.body,
        )}
    </>
  );
}
