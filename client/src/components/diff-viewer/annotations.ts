/* Generic annotation slots for the DiffViewer. The viewer stays domain-agnostic:
   callers decide what to render (finding dots, inline cards, …) per path/line. */
import type { ReactNode } from "react";
import type { Line } from "./helpers";

/** Visual emphasis for one diff row. */
export interface LineDecoration {
  /** CSS colour for an inset left accent bar. */
  accent?: string;
  /** Right-aligned content on the row (e.g. a pill). */
  trailing?: ReactNode;
}

export interface DiffAnnotations {
  /** Rendered after the path in a file card's header. */
  fileHeaderAdornment?: (path: string) => ReactNode;
  /** Rendered at the top of an open file card's body. */
  fileTop?: (path: string) => ReactNode;
  /** Accent bar / trailing pill for a given row. */
  lineDecoration?: (path: string, ln: Line) => LineDecoration | null | undefined;
  /** Rendered under a given row, aligned with the comment-thread rail. */
  lineAnnotations?: (path: string, ln: Line) => ReactNode;
}
