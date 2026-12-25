/** What the organiser says to everyone who opens the link, under the name of the list. */
export function Greeting({ children }: { children: string | null }) {
  return children && <p className="mt-2 text-lg wrap-anywhere whitespace-pre-line text-muted">{children}</p>;
}
