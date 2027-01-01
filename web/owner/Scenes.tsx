import type { ReactNode } from "react";
import { m } from "../paraglide/messages.js";
import { Icon } from "../ui/Icon.tsx";
import { Parcel, Present } from "../ui/Parcel.tsx";

/**
 * What happens with a list, shown with the same things that people see later. Words beside each
 * scene say the same, so screen readers leave them out.
 */
function Scene({ children }: { children: ReactNode }) {
  return (
    <div
      aria-hidden
      className="grid content-center rounded-md bg-tint p-3 max-sm:row-span-2 max-sm:self-start sm:min-h-48 sm:p-5"
    >
      {/* On a phone it is a small picture beside its words, so its own words need not be read. */}
      <div className="grid justify-items-center max-sm:[zoom:0.55] max-[22.5rem]:[zoom:0.42]">{children}</div>
    </div>
  );
}

const SHEET = "w-full max-w-64 rounded-md bg-surface shadow-sheet";

export function WritingScene() {
  return (
    <Scene>
      <div className={`divide-y divide-line ${SHEET}`}>
        {[m.sample_idea_other(), m.sample_idea()].map((name) => (
          <p key={name} className="px-4 py-2.5 font-bold">
            {name}
          </p>
        ))}
        <p className="flex items-center gap-2 px-4 py-2.5 font-medium text-accent">
          <span className="underline decoration-accent/40 decoration-2 underline-offset-4">
            https://…
          </span>
          <span className="h-5 w-0.5 bg-accent" />
        </p>
      </div>
    </Scene>
  );
}

export function SendingScene() {
  return (
    <Scene>
      <div className="w-full max-w-64 rounded-2xl rounded-br-xs bg-accent p-2 text-on-accent">
        <div className="flex overflow-hidden rounded-lg bg-surface text-ink">
          <Present className="w-20" />
          <p className="min-h-20 flex-1 content-center px-3 py-2 text-lg leading-tight font-extrabold">
            {m.sample_list()}
          </p>
        </div>
        <p className="px-2 pt-2 pb-1 font-medium underline underline-offset-4">https://…</p>
      </div>
    </Scene>
  );
}

/** The same idea from both sides. That it looks untouched to the organiser is the whole point. */
export function SurpriseScene() {
  return (
    <Scene>
      <div className="grid w-full max-w-64 gap-3">
        <Side name={m.guests_see()}>
          <Parcel className="size-10" />
        </Side>
        <Side name={m.you_see()}>
          <span className="grid size-10 place-items-center rounded-sm bg-tint text-accent">
            <Icon name="idea" />
          </span>
        </Side>
      </div>
    </Scene>
  );
}

function Side({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div>
      <p className="mb-1 font-semibold text-muted">{name}</p>
      <div className={`flex items-center gap-3 p-2.5 ${SHEET}`}>
        {children}
        <span className="font-bold">{m.sample_idea()}</span>
      </div>
    </div>
  );
}
