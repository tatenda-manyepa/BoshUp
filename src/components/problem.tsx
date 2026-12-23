import type { ReactNode } from "react";

/** A plain "something went wrong" card, used by the error and not-found pages. */
export function Problem({ title, children, actions }: { title: string; children: ReactNode; actions: ReactNode }) {
  return (
    <div className="card mx-auto max-w-md animate-rise p-7 text-center">
      <h1 className="h1 text-2xl">{title}</h1>
      <div className="mt-2 text-sm leading-relaxed text-muted">{children}</div>
      <div className="mt-6 flex flex-wrap justify-center gap-3">{actions}</div>
    </div>
  );
}
