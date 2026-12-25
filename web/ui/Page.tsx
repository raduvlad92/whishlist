import type { ReactNode } from "react";

export function Page({ announcement, children }: { announcement: string; children: ReactNode }) {
  return (
    <main className="mx-auto max-w-xl px-4 py-8">
      {/* Always present, because screen readers only notice changes to a region they already know. */}
      <p role="status" className="sr-only">
        {announcement}
      </p>
      {children}
    </main>
  );
}

type MessageProps = { title: string; body: string; children?: ReactNode };

export function Message({ title, body, children }: MessageProps) {
  return (
    <>
      <h1 className="text-2xl font-bold text-balance">{title}</h1>
      <p className="mt-2 text-muted">{body}</p>
      {children}
    </>
  );
}
