import { type ReactNode, type Ref, useEffect } from "react";
import { Cover } from "./Cover.tsx";
import { LanguagePicker } from "./LanguagePicker.tsx";
import { Paper } from "./Paper.tsx";

type PageProps = {
  title: string;
  announcement?: string;
  /** Fills the top of a phone, or stays beside the page on a wide screen. */
  cover?: ReactNode;
  children: ReactNode;
};

/** A page for guests. */
export function Page({ title, announcement, cover, children }: PageProps) {
  return (
    <Frame title={title} announcement={announcement} hasCover={Boolean(cover)}>
      <div className={cover ? "lg:grid lg:grid-cols-[25rem_minmax(0,1fr)]" : ""}>
        {cover ? (
          <div className="lg:sticky lg:top-0 lg:h-dvh lg:overflow-y-auto">{cover}</div>
        ) : (
          <PaperEdge className="h-19" />
        )}
        <div className="mx-auto w-full max-w-2xl px-4 pt-5 pb-12 sm:px-6 sm:pt-6 lg:pt-10 xl:max-w-5xl">
          {children}
        </div>
      </div>
    </Frame>
  );
}

type MessageProps = Omit<PageProps, "cover" | "children"> & {
  heading: string;
  headingRef?: Ref<HTMLHeadingElement>;
  body: string;
  children?: ReactNode;
};

/** A page with a single thing to say, on the tag of a gift that can't be opened. */
export function MessagePage({ title, announcement, heading, body, ...props }: MessageProps) {
  const { headingRef, children } = props;
  return (
    <Frame title={title} announcement={announcement}>
      <Cover
        title={heading}
        headingRef={headingRef}
        className="min-h-dvh sm:[--x:calc(50%-11.25rem)] sm:[--y:22dvh]"
      >
        <p className="mt-1.5 text-lg leading-snug text-muted">{body}</p>
        {children}
      </Cover>
    </Frame>
  );
}

type FrameProps = Omit<PageProps, "cover"> & { hasCover?: boolean };

function Frame({ title, announcement, hasCover = false, children }: FrameProps) {
  useEffect(() => {
    document.title = title;
  }, [title]);
  return (
    <>
      {/* First, so that someone who can't read the page finds this before anything else. */}
      <header
        className={`absolute top-3 right-4 z-10 ${hasCover ? "lg:right-[calc(100%-24rem)]" : ""}`}
      >
        <LanguagePicker isShort />
      </header>
      <main>
        {/* Always present, because screen readers only notice changes to a region they already know. */}
        <p role="status" className="sr-only">
          {announcement}
        </p>
        {children}
      </main>
    </>
  );
}

/** A strip of wrapping paper with a ribbon along it. */
export function PaperEdge({ className }: { className: string }) {
  return (
    <div aria-hidden className={`only-colour relative overflow-hidden ${className}`}>
      <Paper scale={0.6} />
      <div className="absolute inset-x-0 bottom-0 h-3 border-y-2 border-ribbon-fold bg-ribbon" />
    </div>
  );
}
