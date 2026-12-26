// Stands in for Resend on this machine. It delivers nothing, but shows every email in the terminal
// and keeps it, so that tests can read it.
import { createServer } from "node:http";
import { text } from "node:stream/consumers";

const PORT = 4174;
export const MAILBOX = `http://127.0.0.1:${PORT}`;

/** What it answers for addresses that begin like this, to see what happens when something fails. */
const problems = {
  refused: { status: 422, name: "invalid_to_address" },
  broken: { status: 500, name: "application_error" },
};

export function startMailbox() {
  const mails = [];

  function take(key, message) {
    const [to] = message.to;
    const problem = Object.keys(problems).find((start) => to.startsWith(start));
    if (problem) return problems[problem];
    let index = mails.findIndex((mail) => mail.key === key);
    if (index < 0) {
      index = mails.push({ key, ...message }) - 1;
      const link = message.text.match(/https?:\S+/)?.[0];
      console.log(`\nEmail to ${to}: ${message.subject}\n${link}\n`);
    }
    return { status: 200, id: String(index) };
  }

  const server = createServer(async (request, response) => {
    const { status, ...body } =
      request.method === "GET"
        ? { status: 200, mails }
        : take(request.headers["idempotency-key"], JSON.parse(await text(request)));
    response.writeHead(status, { "Content-Type": "application/json" });
    response.end(JSON.stringify(body));
  });
  server.listen(PORT, "127.0.0.1");
  // Whatever was started with it decides when this ends.
  server.unref();
}
