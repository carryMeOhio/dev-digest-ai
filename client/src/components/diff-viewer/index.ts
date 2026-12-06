/* diff-viewer — unified-diff viewer with optional inline GitHub comments.
   Public surface: the DiffViewer component, the DiffCommentApi contract,
   the generic DiffAnnotations slots, and the patch parser. */
export { DiffViewer } from "./DiffViewer";
export type { FileTarget } from "./FileCard";
export { parsePatch } from "./helpers";
export type { Line } from "./helpers";
export type { DiffCommentApi } from "./comments";
export type { DiffAnnotations, LineDecoration } from "./annotations";
