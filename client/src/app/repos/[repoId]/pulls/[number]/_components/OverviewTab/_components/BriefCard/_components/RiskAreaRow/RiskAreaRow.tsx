"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Icon } from "@devdigest/ui";
import type { BriefRiskArea } from "@devdigest/shared";
import { KIND_ICON, SEVERITY_TONE } from "../../constants";
import { fileRef, focusHref } from "../../helpers";
import { s } from "./styles";

interface LinkProps {
  search: string;
  onOpen: (file: string, line: number | null) => void;
}

export function RiskAreaRow({ risk, search, onOpen }: { risk: BriefRiskArea } & LinkProps) {
  const t = useTranslations("brief.risks");
  const [open, setOpen] = React.useState(false);
  const id = React.useId();
  const KindIcon = Icon[KIND_ICON[risk.kind]];
  const tone = SEVERITY_TONE[risk.severity];
  return (
    <li style={s.item}>
      <div style={s.top}>
        <KindIcon size={14} aria-hidden />
        <span style={s.title}>{risk.title}</span>
        <Badge color={tone.color} bg={tone.bg}>
          {t("severity", { severity: t(`level.${risk.severity}`) })}
        </Badge>
        <button
          type="button"
          style={s.toggle}
          aria-expanded={open}
          aria-controls={id}
          aria-label={t("showDetails", { title: risk.title })}
          onClick={() => setOpen((o) => !o)}
        >
          {open ? <Icon.ChevronDown size={12} aria-hidden /> : <Icon.ChevronRight size={12} aria-hidden />}
        </button>
      </div>
      <div id={id} hidden={!open}>
        {open && <p style={s.explanation}>{risk.explanation}</p>}
      </div>
      <a
        style={s.link}
        href={focusHref(search, risk.file, risk.line)}
        onClick={(e) => {
          e.preventDefault();
          onOpen(risk.file, risk.line);
        }}
      >
        {fileRef(risk.file, risk.line)}
      </a>
    </li>
  );
}

export function RiskAreaList({ risks, search, onOpen }: { risks: BriefRiskArea[] } & LinkProps) {
  const t = useTranslations("brief");
  if (risks.length === 0) return <p style={s.muted}>{t("noRisks")}</p>;
  return (
    <ul style={s.list}>
      {risks.map((r, i) => (
        <RiskAreaRow key={`${r.file}:${r.line}:${i}`} risk={r} search={search} onOpen={onOpen} />
      ))}
    </ul>
  );
}
