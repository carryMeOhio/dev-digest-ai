import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import prReview from "../../../../../../../../../../messages/en/prReview.json";
import shell from "../../../../../../../../../../messages/en/shell.json";
import type { DiffCommentApi } from "@/components/diff-viewer";
import type { FileGroup } from "../../types";
import { mkFile, mkFinding } from "../../fixtures.test-data";
import { findingsByFile } from "../../helpers";
import { SmartDiffGroups } from "./SmartDiffGroups";

afterEach(cleanup);

const commenting: DiffCommentApi = {
  comments: [],
  canComment: false,
  showComments: false,
  posting: false,
  onSubmit: async () => {
    throw new Error("unused");
  },
};

const GROUPS: FileGroup[] = [
  { role: "core", files: [mkFile("src/a.ts"), mkFile("src/b.ts")] },
  { role: "wiring", files: [mkFile("README.md")] },
];

function renderGroups(findings = [mkFinding({ id: "1", file: "src/a.ts" })]) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ prReview, shell }}>
      <SmartDiffGroups
        groups={GROUPS}
        byFile={findingsByFile(findings)}
        annotations={{}}
        commenting={commenting}
      />
    </NextIntlClientProvider>,
  );
}

describe("SmartDiffGroups", () => {
  it("renders every group header collapsed by default, without file bodies", () => {
    renderGroups();
    const core = screen.getByRole("button", { name: /Core logic/ });
    const wiring = screen.getByRole("button", { name: /Wiring/ });
    expect(core).toHaveAttribute("aria-expanded", "false");
    expect(wiring).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("src/a.ts")).not.toBeInTheDocument();
    expect(screen.queryByText("README.md")).not.toBeInTheDocument();
  });

  it("shows file counts and the group descriptions", () => {
    renderGroups();
    expect(screen.getByText("2 files")).toBeInTheDocument();
    expect(screen.getByText("1 file")).toBeInTheDocument();
    expect(screen.getByText("Barrels, config, env, CI and agent files")).toBeInTheDocument();
  });

  it("shows the flagged-files dot only on groups with open findings", () => {
    renderGroups();
    expect(screen.getAllByLabelText("1 file with open findings")).toHaveLength(1);
    const core = screen.getByRole("button", { name: /Core logic/ });
    expect(core).toContainElement(screen.getByLabelText("1 file with open findings"));
  });

  it("excludes dismissed findings from the dot", () => {
    renderGroups([mkFinding({ id: "1", file: "src/a.ts", dismissed_at: "2026-01-01" })]);
    expect(screen.queryByLabelText(/with open findings/)).not.toBeInTheDocument();
  });

  it("counts files, not findings", () => {
    renderGroups([
      mkFinding({ id: "1", file: "src/a.ts" }),
      mkFinding({ id: "2", file: "src/a.ts", start_line: 13, end_line: 13 }),
      mkFinding({ id: "3", file: "src/b.ts" }),
    ]);
    expect(screen.getByLabelText("2 files with open findings")).toBeInTheDocument();
  });

  it("expands a group on click, showing only that group's files, and collapses again", () => {
    renderGroups();
    const core = screen.getByRole("button", { name: /Core logic/ });
    fireEvent.click(core);
    expect(core).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("src/a.ts")).toBeInTheDocument();
    expect(screen.getByText("src/b.ts")).toBeInTheDocument();
    expect(screen.queryByText("README.md")).not.toBeInTheDocument();
    fireEvent.click(core);
    expect(core).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("src/a.ts")).not.toBeInTheDocument();
  });
});
