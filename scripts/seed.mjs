// Adds a fresh copy of Leo's list to the running local backend and prints its links.
import { seedLeo } from "../tests/backend.ts";
import { withTelescope } from "../tests/fixtures/leo.ts";

const origin = process.argv[2] ?? "http://localhost:5190";
const { links } = await seedLeo(withTelescope);
for (const [name, { publicId, secret }] of Object.entries(links)) {
  console.log(`${name.padEnd(7)}${origin}/g/${publicId}#${secret}`);
}
