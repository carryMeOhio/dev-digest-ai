import { Suspense } from "react";
import { ConfigureRunView } from "./_components/ConfigureRunView";

/* Route: /multi-agent (Configure run). Thin entry — the screen lives in
   _components/ConfigureRunView. Suspense: the view reads ?pr via useSearchParams. */
export default function MultiAgentPage() {
  return (
    <Suspense fallback={null}>
      <ConfigureRunView />
    </Suspense>
  );
}
