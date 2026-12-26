import { LANGUAGE_IN_LINK, LANGUAGES } from "../shared/languages.ts";
import { share_body, share_title } from "../web/paraglide/messages.js";

/**
 * Chats show a title, a text and a picture beside a link. Their servers take them from our page,
 * and know neither the list nor who is going to read it. The preview is the same for every link,
 * so it can never give anything away. Only its language is in the address.
 */
export function addPreview(page: string, address: string): string {
  const { origin, searchParams } = new URL(address);
  const wanted = searchParams.get(LANGUAGE_IN_LINK);
  const language = LANGUAGES.find((name) => name === wanted) ?? "en";
  let result = page
    .replace('<html lang="en">', `<html lang="${language}">`)
    // Chats don't look for a picture at an address without a domain.
    .replace('content="/preview.png"', `content="${origin}/preview.png"`);
  for (const text of [share_title, share_body]) {
    result = result.replaceAll(text({}, { locale: "en" }), text({}, { locale: language }));
  }
  return result;
}
