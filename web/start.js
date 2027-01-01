// What people see if the app itself can't be loaded. It is part of the page, because a file of its
// own could be the one that is missing. After a change, worker/policy.ts needs its new hash.
(() => {
  const TEXTS = {
    en: ["This is taking longer than usual", "Check your connection and try again.", "Try again"],
    de: [
      "Das dauert länger als sonst",
      "Prüf deine Verbindung und versuch es noch einmal.",
      "Noch einmal versuchen",
    ],
    es: [
      "Está tardando más de lo normal",
      "Comprueba tu conexión e inténtalo de nuevo.",
      "Intentarlo de nuevo",
    ],
    fr: [
      "C’est plus long que d’habitude",
      "Vérifie ta connexion et réessaie.",
      "Réessayer",
    ],
    it: ["Ci vuole più del solito", "Controlla la connessione e riprova.", "Riprova"],
    nl: [
      "Dit duurt langer dan normaal",
      "Controleer je verbinding en probeer het opnieuw.",
      "Opnieuw proberen",
    ],
    ro: [
      "Durează mai mult decât de obicei",
      "Verifică conexiunea și încearcă din nou.",
      "Încearcă din nou",
    ],
  };
  const root = () => document.getElementById("root");
  const isEmpty = () => !root()?.hasChildNodes();

  function add(parent, name, text, style) {
    const element = document.createElement(name);
    element.textContent = text;
    // The styles of the app may be what is missing.
    element.style.cssText = style;
    parent.append(element);
    return element;
  }

  function explain() {
    if (!root() || !isEmpty()) return;
    const languages = navigator.languages.map((tag) => tag.slice(0, 2));
    const language = languages.find((name) => Object.hasOwn(TEXTS, name)) ?? "en";
    const [title, body, action] = TEXTS[language];
    document.documentElement.lang = language;
    // The app removes this in case it arrives after all.
    const box = add(
      root(),
      "main",
      "",
      "max-width: 22rem; margin: 20vh auto; padding: 0 1rem; text-align: center",
    );
    add(box, "h1", title, "font-size: 1.5rem; font-weight: 700");
    add(box, "p", body, "margin: 0.75rem 0 1.25rem");
    const button = add(
      box,
      "button",
      action,
      "min-height: 3rem; padding: 0 1.25rem; border: 2px solid; border-radius: 0.375rem; font: inherit; font-weight: 700",
    );
    // Keeps the part of the address after the #, which opens a list.
    button.addEventListener("click", () => location.reload());
  }

  // What goes wrong with a file is only known where it happens, or on the way there.
  addEventListener(
    "error",
    ({ target }) => {
      const isFile = target instanceof HTMLScriptElement || target?.rel === "stylesheet";
      if (!isFile || !isEmpty()) return;
      const [visit] = performance.getEntriesByType("navigation");
      // Once by itself, because that is often enough.
      if (visit?.type === "reload") addEventListener("load", () => setTimeout(explain));
      else setTimeout(() => location.reload(), 1000);
    },
    true,
  );
  // An answer that never comes is not an error.
  setTimeout(explain, 10_000);
})();
