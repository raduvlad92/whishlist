import type { Language } from "../../shared/languages.ts";
import { showReference, writeGiftAddress } from "../../shared/mail.ts";

/**
 * The words of our emails. They never say what somebody chose or from whose list: an email is easily
 * seen by others, and nobody should be able to make us send a text of theirs to a stranger.
 */

export type LetterKind = "link" | "reminder";

type Words = {
  subject: string;
  heading: string;
  intro: (day: string) => string;
};
type SharedWords = {
  open: string;
  once: string;
  again: string;
  reference: (reference: string) => string;
  mistake: string;
};

const words: Record<Language, Record<LetterKind, Words> & SharedWords> = {
  en: {
    link: {
      subject: "Your private link to your gift",
      heading: "Here is your gift",
      intro: (day) =>
        `On ${day}, you chose something from a list of gift ideas. This link lets you manage it in any browser.`,
    },
    reminder: {
      subject: "Do you have the gift yet?",
      heading: "Do you have the gift yet?",
      intro: (day) =>
        `On ${day}, you chose something from a list of gift ideas and asked us to remind you once. If you have it by now, mark it as bought. If you’ve changed your mind, let it go, so that someone else can choose it.`,
    },
    open: "Open my gift",
    once: "The link works once and for 24 hours. Don’t pass this email on: whoever opens the link can change your choice.",
    again: "Get a new link later, or delete your address:",
    reference: (reference) => `Your reference is ${reference}.`,
    mistake:
      "You don’t know what this is about? Then someone has probably mistyped their address. You can ignore this email.",
  },
  de: {
    link: {
      subject: "Dein privater Link zu deinem Geschenk",
      heading: "Hier geht es zu deinem Geschenk",
      intro: (day) =>
        `Am ${day} hast du etwas von einer Liste mit Geschenkideen ausgesucht. Mit diesem Link kannst du es in jedem Browser verwalten.`,
    },
    reminder: {
      subject: "Hast du das Geschenk schon?",
      heading: "Hast du das Geschenk schon?",
      intro: (day) =>
        `Am ${day} hast du etwas von einer Liste mit Geschenkideen ausgesucht und wolltest einmal daran erinnert werden. Wenn du es schon hast, markier es als gekauft. Wenn du es dir anders überlegt hast, gib es frei, damit es jemand anderes aussuchen kann.`,
    },
    open: "Mein Geschenk öffnen",
    once: "Der Link funktioniert nur einmal und nur 24 Stunden lang. Gib diese E-Mail nicht weiter: Wer den Link öffnet, kann deine Wahl ändern.",
    again: "Später einen neuen Link holen oder deine Adresse löschen:",
    reference: (reference) => `Deine Kennung ist ${reference}.`,
    mistake:
      "Du weißt nicht, worum es geht? Dann hat sich wahrscheinlich jemand bei der Adresse vertippt. Du kannst diese E-Mail ignorieren.",
  },
  it: {
    link: {
      subject: "Il link privato al tuo regalo",
      heading: "Ecco il tuo regalo",
      intro: (day) =>
        `Hai scelto qualcosa da una lista di idee regalo (${day}). Con questo link puoi gestirlo in qualsiasi browser.`,
    },
    reminder: {
      subject: "Hai già preso il regalo?",
      heading: "Hai già preso il regalo?",
      intro: (day) =>
        `Hai scelto qualcosa da una lista di idee regalo (${day}) e ci hai chiesto di ricordartelo una volta. Se l’hai già preso, segnalo come comprato. Se hai cambiato idea, rinuncia: così può sceglierlo qualcun altro.`,
    },
    open: "Apri il mio regalo",
    once: "Il link funziona una sola volta e per 24 ore. Non inoltrare questa email: chi apre il link può cambiare la tua scelta.",
    again: "Per avere un nuovo link più avanti, o per cancellare il tuo indirizzo:",
    reference: (reference) => `Il tuo codice è ${reference}.`,
    mistake:
      "Non sai di che cosa si tratta? Probabilmente qualcuno ha sbagliato a scrivere il proprio indirizzo. Puoi ignorare questa email.",
  },
  ro: {
    link: {
      subject: "Linkul privat către cadoul tău",
      heading: "Iată cadoul tău",
      intro: (day) =>
        `Pe ${day} ai ales ceva dintr-o listă cu idei de cadouri. Cu acest link îl poți gestiona din orice browser.`,
    },
    reminder: {
      subject: "Ai luat deja cadoul?",
      heading: "Ai luat deja cadoul?",
      intro: (day) =>
        `Pe ${day} ai ales ceva dintr-o listă cu idei de cadouri și ne-ai cerut să-ți amintim o singură dată. Dacă îl ai deja, marchează-l ca fiind cumpărat. Dacă te-ai răzgândit, renunță la el, ca să-l poată alege altcineva.`,
    },
    open: "Deschide cadoul meu",
    once: "Linkul funcționează o singură dată și timp de 24 de ore. Nu da mai departe acest e-mail: cine deschide linkul îți poate schimba alegerea.",
    again: "Pentru un link nou mai târziu sau ca să-ți ștergi adresa:",
    reference: (reference) => `Codul tău este ${reference}.`,
    mistake:
      "Nu știi despre ce e vorba? Probabil cineva și-a scris greșit adresa. Poți ignora acest e-mail.",
  },
};

const dayIn = (language: Language, moment: number) =>
  new Intl.DateTimeFormat(language === "en" ? "en-GB" : language, {
    dateStyle: "long",
    // We don't know where they are, but most of them are not far from there.
    timeZone: "Europe/Berlin",
  }).format(moment);

export type Letter = {
  kind: LetterKind;
  language: Language;
  reference: string;
  secret: string;
  /** When they chose the gift. */
  chosenAt: number;
};

/** Nothing in it was written by a user, so there is nothing to escape. */
export function writeLetter(app: string, { kind, language, reference, secret, chosenAt }: Letter) {
  const { open, once, again, mistake, ...rest } = words[language];
  const { subject, heading, intro } = rest[kind];
  const name = rest.reference(showReference(reference));
  const link = `${app}/my-gifts#${writeGiftAddress({ secret, reference })}`;
  const page = `${app}/my-gifts#${writeGiftAddress({ secret: null, reference })}`;
  const opening = intro(dayIn(language, chosenAt));
  const text = [
    heading,
    opening,
    `${open}:\n${link}`,
    once,
    `${again}\n${page}`,
    name,
    mistake,
  ].join("\n\n");
  const small = 'style="margin:0 0 12px;font-size:14px;line-height:1.5;color:#4a6156"';
  const html = `<!doctype html>
<html lang="${language}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${subject}</title></head>
<body style="margin:0;padding:24px 16px;background:#eef3ee;font-family:system-ui,-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#12291f">
<div style="max-width:480px;margin:0 auto;padding:28px 24px 16px;background:#ffffff;border-top:12px solid #f793ac;border-radius:8px">
<h1 style="margin:0 0 12px;font-size:24px;line-height:1.25">${heading}</h1>
<p style="margin:0 0 20px;font-size:16px;line-height:1.5">${opening}</p>
<p style="margin:0 0 20px"><a href="${link}" style="display:inline-block;padding:14px 22px;background:#0f5b43;border-radius:8px;color:#ffffff;font-size:16px;font-weight:bold;text-decoration:none">${open}</a></p>
<p ${small}>${once}</p>
<p ${small}>${again}<br><a href="${page}" style="color:#0f5b43">${page}</a></p>
<p ${small}>${name}</p>
<p ${small}>${mistake}</p>
</div>
</body>
</html>`;
  return { subject, text, html };
}
