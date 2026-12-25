import { type ReactNode, useEffect } from "react";
import { LanguagePicker } from "./LanguagePicker.tsx";
import { Paper } from "./Paper.tsx";

type PageProps = {
  title: string;
  announcement: string;
  /** Fills the top of a phone, or stays beside the page on a wide screen. */
  cover?: ReactNode;
  children: ReactNode;
};

/** A page for guests. */
export function Page({ title, announcement, cover, children }: PageProps) {
  useEffect(() => {
    document.title = title;
  }, [title]);
  return (
    <div className={cover ? "lg:grid lg:grid-cols-[minmax(26rem,2fr)_3fr]" : ""}>
      {/* First, so that someone who can't read the page finds this before anything else. */}
      <header className="absolute top-4 right-4 z-10">
        <LanguagePicker />
      </header>
      {!cover && <PaperEdge className="h-19" />}
      <main className="contents">
        {/* Always present, because screen readers only notice changes to a region they already know. */}
        <p role="status" className="sr-only">
          {announcement}
        </p>
        {cover && <div className="lg:sticky lg:top-0 lg:h-dvh">{cover}</div>}
        <div className="mx-auto w-full max-w-2xl px-4 pt-6 pb-12 sm:px-6 lg:pt-20">{children}</div>
      </main>
    </div>
  );
}

/** A strip of wrapping paper with a ribbon along it. */
export function PaperEdge({ className }: { className: string }) {
  return (
    <div aria-hidden className={`relative overflow-hidden ${className}`}>
      <Paper scale={0.6} />
      <div className="absolute inset-x-0 bottom-0 h-3 border-y-2 border-ribbon-fold bg-ribbon" />
    </div>
  );
}

type MessageProps = { title: string; body: string; children?: ReactNode };

export function Message({ title, body, children }: MessageProps) {
  return (
    <>
      <h1 className="text-3xl font-extrabold">{title}</h1>
      <p className="mt-2 text-lg text-muted">{body}</p>
      {children}
    </>
  );
}
