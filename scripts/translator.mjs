// Stands in for the model that translates ideas. It marks each text with the language that it is in
// now, such as "Toy train (de)". A text without a mark is in English. The word "untranslatable" is
// too much for it, and "slow" makes it take a while.
import { createServer } from "node:http";
import { setTimeout as wait } from "node:timers/promises";

const PORT = 4176;
export const TRANSLATOR = `http://127.0.0.1:${PORT}`;

const MARK = / \(([a-z]{2})\)$/;

function translate(text, language) {
  const plain = text.replace(MARK, "");
  return {
    language: MARK.exec(text)?.[1] ?? "en",
    text: language === "en" ? plain : `${plain} (${language})`,
  };
}

async function readJson(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

export function startTranslator() {
  const server = createServer(async (request, response) => {
    const { texts, language } = await readJson(request);
    await wait(texts.some((text) => /\bslow\b/i.test(text)) ? 4_000 : 50);
    const answers = texts.flatMap((text, index) =>
      /\buntranslatable\b/i.test(text) ? [] : [[String(index + 1), translate(text, language)]],
    );
    // In the form that the model has, see worker/translate.ts.
    const content = JSON.stringify(Object.fromEntries(answers));
    response.writeHead(200, { "Content-Type": "application/json" });
    response.end(JSON.stringify({ choices: [{ message: { content } }] }));
  });
  server.listen(PORT, "127.0.0.1");
  // Whatever was started with it decides when this ends.
  server.unref();
}
