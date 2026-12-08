/* SmartDiffGroups — role groups (Core logic / Wiring / Boilerplate) as
   collapsible sections, collapsed by default. Each header shows how many of its
   files have open findings; the body is the shared DiffViewer. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@devdigest/ui";
import type { FindingRecord, SmartDiffRole } from "@devdigest/shared";
import {
  DiffViewer,
  type DiffAnnotations,
  type DiffCommentApi,
  type FileTarget,
} from "@/components/diff-viewer";
import { ROLE_META } from "../../constants";
import { countFilesWithOpenFindings } from "../../helpers";
import type { FileGroup } from "../../types";
import { FindingsDot } from "../FindingsDot";
import { s } from "./styles";

export function SmartDiffGroups({
  groups,
  byFile,
  annotations,
  commenting,
  showFindings = true,
  focus,
}: {
  groups: FileGroup[];
  byFile: Map<string, FindingRecord[]>;
  annotations: DiffAnnotations;
  commenting: DiffCommentApi;
  showFindings?: boolean;
  /** Deep-link target: the group containing it opens automatically. */
  focus?: FileTarget | null;
}) {
  const t = useTranslations("prReview");
  const [open, setOpen] = React.useState<Partial<Record<SmartDiffRole, boolean>>>({});

  const focusPath = focus?.path ?? null;
  React.useEffect(() => {
    if (!focusPath) return;
    const g = groups.find((grp) => grp.files.some((f) => f.path === focusPath));
    if (g) setOpen((o) => (o[g.role] ? o : { ...o, [g.role]: true }));
  }, [focusPath, focus?.line, groups]);

  return (
    <div style={s.list}>
      {groups.map((g) => {
        const meta = ROLE_META[g.role];
        const isOpen = !!open[g.role];
        const flagged = countFilesWithOpenFindings(g.files, byFile);
        return (
          <section key={g.role} style={s.group}>
            <button
              type="button"
              aria-expanded={isOpen}
              style={s.header}
              onClick={() => setOpen((o) => ({ ...o, [g.role]: !o[g.role] }))}
            >
              <Icon.ChevronRight size={13} style={s.chevron(isOpen)} />
              <span style={s.swatch(meta.color)} aria-hidden />
              <span style={s.label}>{t(`smartDiff.${meta.labelKey}`)}</span>
              <span style={s.description}>{t(`smartDiff.${meta.descriptionKey}`)}</span>
              <span style={s.right}>
                {showFindings && flagged > 0 && (
                  <FindingsDot
                    count={flagged}
                    label={t("smartDiff.filesWithFindings", { count: flagged })}
                  />
                )}
                <span style={s.count}>{t("smartDiff.filesCount", { count: g.files.length })}</span>
              </span>
            </button>
            {isOpen && (
              <div style={s.body}>
                <DiffViewer
                  files={g.files}
                  commenting={commenting}
                  annotations={annotations}
                  focus={focus}
                />
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
