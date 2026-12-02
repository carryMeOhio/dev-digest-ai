"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Icon, MonoLink } from "@devdigest/ui";
import type { BlastRadius, DownstreamImpact } from "@devdigest/shared";
import { githubBlobUrl } from "@/lib/github-urls";
import { CRON_TONE, ENDPOINT_TONE, s } from "./styles";

interface BlastTreeProps {
  blast: BlastRadius;
  repoFullName: string | null | undefined;
  headSha: string | null | undefined;
}

interface SymbolRowProps {
  item: DownstreamImpact;
  declFile: string | undefined;
  defaultOpen: boolean;
  repoFullName: string | null | undefined;
  headSha: string | null | undefined;
}

function SymbolRow({ item, declFile, defaultOpen, repoFullName, headSha }: SymbolRowProps) {
  const t = useTranslations("blast");
  const [open, setOpen] = React.useState(defaultOpen);
  const Chevron = open ? Icon.ChevronDown : Icon.ChevronRight;
  const linkable = !!repoFullName && !!headSha;

  return (
    <li style={s.row}>
      <button
        type="button"
        style={s.rowHead}
        aria-expanded={open}
        aria-label={t(open ? "collapse" : "expand", { symbol: item.symbol })}
        onClick={() => setOpen((o) => !o)}
      >
        <Chevron size={14} />
        <span className="mono" style={s.symbol}>
          {item.symbol}
        </span>
        {declFile && (
          <span className="mono" style={s.file}>
            {declFile}
          </span>
        )}
        <span style={s.count}>{t("callerCount", { count: item.callers.length })}</span>
      </button>
      {open && (
        <div style={s.body}>
          <ul style={s.callers}>
            {item.callers.map((c) => (
              <li key={`${c.file}:${c.line}:${c.name}`} style={s.caller}>
                {linkable ? (
                  <MonoLink href={githubBlobUrl(repoFullName, headSha, c.file, c.line)}>
                    {c.file}:{c.line}
                  </MonoLink>
                ) : (
                  <span className="mono">
                    {c.file}:{c.line}
                  </span>
                )}
                <span className="mono" style={s.callerName}>
                  ({c.name})
                </span>
              </li>
            ))}
          </ul>
          {(item.endpoints_affected.length > 0 || item.crons_affected.length > 0) && (
            <div style={s.chips}>
              {item.endpoints_affected.map((e) => (
                <Badge key={`e:${e}`} icon="Globe" mono {...ENDPOINT_TONE}>
                  {e}
                </Badge>
              ))}
              {item.crons_affected.map((c) => (
                <Badge key={`c:${c}`} icon="Clock" mono {...CRON_TONE}>
                  {c}
                </Badge>
              ))}
            </div>
          )}
        </div>
      )}
    </li>
  );
}

/** Tree view: one collapsible row per changed symbol that has callers. */
export function BlastTree({ blast, repoFullName, headSha }: BlastTreeProps) {
  const declFiles = new Map(blast.changed_symbols.map((c) => [c.name, c.file]));
  return (
    <ul style={s.list}>
      {blast.downstream.map((d, i) => (
        <SymbolRow
          key={d.symbol}
          item={d}
          declFile={declFiles.get(d.symbol)}
          defaultOpen={i === 0}
          repoFullName={repoFullName}
          headSha={headSha}
        />
      ))}
    </ul>
  );
}
