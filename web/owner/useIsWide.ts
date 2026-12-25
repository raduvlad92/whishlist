import { useSyncExternalStore } from "react";

const wide = matchMedia("(min-width: 64rem)");
const subscribe = (onChange: () => void) => {
  wide.addEventListener("change", onChange);
  return () => wide.removeEventListener("change", onChange);
};

/** Whether a form has room for a preview beside it. The same width as "lg:" in class names. */
export const useIsWide = () => useSyncExternalStore(subscribe, () => wide.matches);
