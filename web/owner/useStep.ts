import { useEffect } from "react";
import { useSearchParams } from "react-router";

/**
 * A second step of a form. It has its own address, so that Back returns to the form. After a reload
 * there is nothing in the form to go on with, so its first step is back, and it stays until someone
 * asks for the second one again.
 */
export function useStep(name: string, isReady: boolean) {
  const [search, setSearch] = useSearchParams();
  const isWanted = search.has(name);
  useEffect(() => {
    if (isWanted && !isReady) setSearch({}, { replace: true });
  }, [isWanted, isReady, setSearch]);
  return { isOpen: isWanted && isReady, open: () => setSearch({ [name]: "" }) };
}
