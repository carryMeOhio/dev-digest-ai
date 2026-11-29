/* FindingsDot — a red ● marking files/groups with open findings, with an optional count. */
import React from "react";
import { s } from "./styles";

export function FindingsDot({ count, label }: { count?: number; label?: string }) {
  return (
    <span style={s.wrap} aria-label={label} title={label}>
      <span aria-hidden>●</span>
      {count != null && <span className="tnum">{count}</span>}
    </span>
  );
}
