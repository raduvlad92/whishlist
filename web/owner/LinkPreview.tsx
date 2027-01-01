import type { Copies } from "../../shared/commitments.ts";
import type { OptionView } from "../../shared/contracts.ts";
import { publicKind } from "../../shared/kinds.ts";
import type { Language } from "../../shared/languages.ts";
import type { Picture } from "../../shared/pictures.ts";
import { m } from "../paraglide/messages.js";
import { buttonStyle } from "../ui/Button.tsx";
import { Card } from "../ui/Card.tsx";
import { Cover } from "../ui/Cover.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Options, PriceSource } from "../ui/Options.tsx";
import { StillWanted } from "../ui/StillWanted.tsx";
import { chooseText } from "../ui/words.ts";
import { languageOf, type Role, worksUntil } from "./Links.tsx";
import type { OwnList } from "./ListPage.tsx";
import { coverOf, pictureOf } from "./OwnPicture.tsx";

/** Where a preview is going to be, and what brings it there. */
export function NoPreview({ children }: { children: string }) {
  return (
    <div className="grid justify-items-center gap-2 rounded-md border-2 border-dashed border-edge px-5 py-9 text-center text-muted">
      <Icon name="idea" className="size-8 text-accent" />
      <p>{children}</p>
    </div>
  );
}

type Look = "primary" | "choice";
type IdeaPreviewProps = {
  idea: Parameters<typeof Card>[0]["idea"] &
    { options: OptionView[]; picture: Picture | null; copies: Copies };
  role: Role;
};

/** An idea as it looks behind a link, always as if nobody had chosen it. The truth would spoil it. */
export function IdeaPreview({ idea, role }: IdeaPreviewProps) {
  // Looks like the real button. It would do nothing, so nobody has to come across it.
  const button = (_: unknown, look: Look) => (
    <span aria-hidden className={buttonStyle(look, "pointer-events-none")}>
      {chooseText(idea.kind)}
    </span>
  );
  return (
    <div>
      <Card idea={idea} picture={pictureOf(idea)}>
        {role === "guest" && idea.copies !== 1 && <StillWanted left={idea.copies} />}
        <Options
          kind={idea.kind}
          options={idea.options}
          action={role === "guest" ? button : undefined}
        />
      </Card>
    </div>
  );
}

type Props = {
  list: OwnList;
  fields: {
    role: Role;
    greeting: string;
    expiresAt: number | null;
    language: Language | null;
  };
  shown: OwnList["wishes"];
};

/** What people with the link will see. */
export function LinkPreview({ list, fields, shown }: Props) {
  const { role, greeting, expiresAt, language } = fields;
  return (
    <div className="bg-canvas">
      <Cover title={list.title} greeting={greeting.trim()} picture={coverOf(list)} level={2} />
      <div className="p-4">
        {shown.length === 0 && <NoPreview>{m.preview_empty()}</NoPreview>}
        <div className="grid gap-4">
          {shown.map((wish) => (
            <IdeaPreview
              key={wish.id}
              idea={{ ...wish, kind: publicKind(wish.kind) }}
              role={role}
            />
          ))}
        </div>
        <div className="mt-5 empty:hidden">
          <PriceSource wishes={shown} />
        </div>
        {expiresAt !== null && <p className="mt-5">{worksUntil(expiresAt)}</p>}
        {language && <p className="mt-2">{languageOf(language)}</p>}
      </div>
    </div>
  );
}
