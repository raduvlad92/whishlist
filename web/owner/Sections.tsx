import { NavLink } from "react-router";
import { m } from "../paraglide/messages.js";

/** The two things an organiser keeps here. */
export function Sections() {
  const sections = [
    { to: "/lists", name: m.my_lists() },
    { to: "/private", name: m.private_ideas() },
  ];
  return (
    <nav aria-label={m.app_name()} className="flex gap-6 border-b-2 border-line">
      {sections.map(({ to, name }) => (
        <NavLink
          key={to}
          to={to}
          className="-mb-0.5 flex min-h-11 items-center border-b-4 border-transparent font-bold text-muted hover:text-accent aria-[current=page]:border-accent aria-[current=page]:text-accent"
        >
          {name}
        </NavLink>
      ))}
    </nav>
  );
}
