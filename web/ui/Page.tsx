import { type ReactNode, useEffect } from "react";
import { LanguagePicker } from "./LanguagePicker.tsx";

type PageProps = { title: string; announcement: string; children: ReactNode };

export function Page({ title, announcement, children }: PageProps) {
  useEffect(() => {
    document.title = title;
  }, [title]);
  return (
    <>
      <header className="mx-auto flex max-w-xl justify-end px-4 pt-2">
        <LanguagePicker />
      </header>
      <main className="mx-auto max-w-xl px-4 pt-2 pb-8">
        {/* Always present, because screen readers only notice changes to a region they already know. */}
        <p role="status" className="sr-only">
          {announcement}
        </p>
        {children}
      </main>
    </>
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
