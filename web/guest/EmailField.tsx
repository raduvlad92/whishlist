import { useRef, useState } from "react";
import { m } from "../paraglide/messages.js";
import { Field } from "../ui/Field.tsx";

/** An address that somebody types, and whether it can be one. */
export function useEmail() {
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [isWrong, setIsWrong] = useState(false);
  const refuse = () => {
    setIsWrong(true);
    input.current?.focus();
  };
  return {
    input,
    text,
    isWrong,
    refuse,
    change: (text: string) => {
      setText(text);
      setIsWrong(false);
    },
    /** The address, or null after saying that it can't be one. */
    read: () => {
      const address = text.trim();
      // Browsers accept what has no country or the like at the end, and our server doesn't.
      if (input.current?.validity.valid && /@.+\.[a-z]{2,}$/i.test(address)) return address;
      refuse();
      return null;
    },
  };
}

type Props = { email: ReturnType<typeof useEmail>; hint?: string };

export function EmailField({ email, hint }: Props) {
  return (
    <Field label={m.mail_label()} hint={hint} error={email.isWrong ? m.mail_invalid() : undefined}>
      {(control) => (
        <input
          {...control}
          ref={email.input}
          type="email"
          autoComplete="email"
          enterKeyHint="send"
          maxLength={254}
          value={email.text}
          onChange={(event) => email.change(event.target.value)}
        />
      )}
    </Field>
  );
}
