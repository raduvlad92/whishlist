import { httpRouter } from "convex/server";
import type { z } from "zod";
import type { BackupReply } from "../shared/backup.ts";
import {
  adjustCall,
  askCall,
  backupCall,
  beginPictureCall,
  changeCall,
  exchangeCall,
  failureCall,
  finishBackupCall,
  finishPictureCall,
  finishTextsCall,
  guestPictureCall,
  healthCall,
  issueCall,
  listCall,
  mailCall,
  nameCall,
  ownPictureCall,
  pledgeCall,
  receiptsCall,
  recoverCall,
  reportCall,
  reserveCall,
  revealCall,
  servicePaths,
  sweepPicturesCall,
  takeOwnTextsCall,
  takePictureCall,
  takeTextsCall,
  versionCall,
} from "../shared/contracts.ts";
import { SERVICE_TOKEN_HEADER, verifyServiceToken } from "../shared/serviceToken.ts";
import { internal } from "./_generated/api";
import { type ActionCtx, env, httpAction } from "./_generated/server";
import type { ChangeResult, TakeResult } from "./guest/attempts.ts";
import { changeMail } from "./guest/contacts.ts";
import { seal } from "./jobs/backup.ts";
import { isPaused } from "./lib/pauses.ts";
import { mailSettings } from "./mail/settings.ts";

/**
 * Guest traffic enters here, and only from our Worker. The functions behind these routes are
 * internal, so there is no public Convex function a browser could call instead. Pictures take the
 * same way, also those of organisers, who otherwise talk to Convex directly.
 */
const http = httpRouter();

type Reply = { status: number; body: unknown };

const ok = (body: unknown): Reply => ({ status: 200, body });
const failed = (status: number, code: string): Reply => ({ status, body: { error: { code } } });
const unavailable = failed(404, "unavailable");
const ownList = failed(409, "own_list");

function serviceRoute<Schema extends z.ZodType>(
  path: string,
  schema: Schema,
  handle: (ctx: ActionCtx, input: z.infer<Schema>) => Promise<Reply>,
) {
  const respond = async (ctx: ActionCtx, request: Request): Promise<Reply> => {
    const body = await request.text();
    const token = request.headers.get(SERVICE_TOKEN_HEADER) ?? "";
    const keys = JSON.parse(env.SERVICE_KEYS) as Record<string, string>;
    if (!(await verifyServiceToken(keys, token, path, body))) return failed(401, "unauthorised");
    if (isPaused("everything") && path !== servicePaths.health) return failed(503, "paused");
    const input = schema.safeParse(JSON.parse(body));
    return input.success ? handle(ctx, input.data) : failed(400, "invalid");
  };
  http.route({
    path,
    method: "POST",
    handler: httpAction(async (ctx, request) => {
      const { status, body } = await respond(ctx, request);
      return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
    }),
  });
}

serviceRoute(servicePaths.exchange, exchangeCall, async (ctx, { language, preferred, ...input }) => {
  const session = await ctx.runMutation(internal.guest.sessions.exchange, input);
  if (!session) return unavailable;
  if (session === "own_list") return ownList;
  const list = await ctx.runQuery(internal.guest.lists.view, {
    publicId: input.publicId,
    sessionDigest: session.usesFreshSession ? input.freshSessionDigest : input.sessionDigest!,
    ownerDigest: input.ownerDigest,
    language,
    preferred,
    now: Date.now(),
  });
  if (list === "own_list") return ownList;
  return list ? ok({ ...session, list }) : unavailable;
});

serviceRoute(servicePaths.list, listCall, async (ctx, input) => {
  const list = await ctx.runQuery(internal.guest.lists.view, { ...input, now: Date.now() });
  if (list === "own_list") return ownList;
  return list ? ok(list) : unavailable;
});

serviceRoute(servicePaths.version, versionCall, async (ctx, input) => {
  const version = await ctx.runQuery(internal.guest.lists.version, { ...input, now: Date.now() });
  if (version === "own_list") return ownList;
  return version ? ok(version) : unavailable;
});

serviceRoute(servicePaths.takeTexts, takeTextsCall, async (ctx, input) => {
  const taken = await ctx.runMutation(internal.guest.translations.take, input);
  if (taken === "own_list") return ownList;
  return taken ? ok(taken) : unavailable;
});

serviceRoute(servicePaths.takeOwnTexts, takeOwnTextsCall, async (ctx, input) => {
  const taken = await ctx.runMutation(internal.owner.translations.take, input);
  if (taken === "signed_out") return failed(401, taken);
  return taken ? ok(taken) : unavailable;
});

serviceRoute(servicePaths.finishTexts, finishTextsCall, async (ctx, input) =>
  ok(await ctx.runMutation(internal.jobs.translations.finish, input)),
);

serviceRoute(servicePaths.reveal, revealCall, async (ctx, input) =>
  (await ctx.runMutation(internal.guest.reveals.confirm, input)) ? ok({}) : unavailable,
);

/** Everything but the outcome, which the status already says. */
function answerOf(result: TakeResult | ChangeResult): Reply {
  if (result.outcome === "unavailable") return unavailable;
  if (result.outcome === "conflict") return failed(409, result.code);
  const { outcome: _, ...answer } = result;
  return ok(answer);
}

/** An attempt that comes too late writes nothing itself, so that it is never in anyone's way. */
async function counted(
  ctx: ActionCtx,
  { publicId }: { publicId: string },
  result: TakeResult,
): Promise<TakeResult> {
  if (result.outcome === "conflict") {
    const count = ctx.runMutation(internal.jobs.figures.recordConflict, { publicId });
    // Whatever goes wrong with that is not the guest's problem.
    await count.catch((error) => console.error(error));
  }
  return result;
}

serviceRoute(servicePaths.reserve, reserveCall, async (ctx, input) =>
  answerOf(
    await counted(ctx, input, await ctx.runMutation(internal.guest.reservations.reserve, input)),
  ),
);

serviceRoute(servicePaths.pledge, pledgeCall, async (ctx, input) =>
  answerOf(await counted(ctx, input, await ctx.runMutation(internal.guest.pledges.make, input))),
);

serviceRoute(servicePaths.receipts, receiptsCall, async (ctx, input) => {
  const args = { ...input, now: Date.now() };
  return ok(await ctx.runQuery(internal.guest.receipts.mine, args));
});

serviceRoute(servicePaths.change, changeCall, async (ctx, input) =>
  answerOf(await ctx.runMutation(internal.guest.receipts.change, input)),
);

serviceRoute(servicePaths.adjust, adjustCall, async (ctx, input) =>
  answerOf(await ctx.runMutation(internal.guest.pledges.adjust, input)),
);

serviceRoute(servicePaths.name, nameCall, async (ctx, input) => {
  const receipt = await ctx.runMutation(internal.guest.receipts.name, input);
  return receipt ? ok({ receipt }) : unavailable;
});

serviceRoute(servicePaths.issue, issueCall, async (ctx, input) => {
  const issued = await ctx.runMutation(internal.guest.recovery.issue, input);
  return issued ? ok(issued) : unavailable;
});

serviceRoute(servicePaths.recover, recoverCall, async (ctx, input) => {
  const entry = await ctx.runMutation(internal.guest.recovery.recover, input);
  return entry ? ok(entry) : unavailable;
});

serviceRoute(servicePaths.mail, mailCall, async (ctx, { request, ...whose }) => {
  const reply = await changeMail(ctx, whose, request);
  if (typeof reply === "object") return ok(reply);
  return failed({ unavailable: 404, mail_paused: 409, too_many_mails: 429 }[reply], reply);
});

serviceRoute(servicePaths.ask, askCall, async (ctx, input) => {
  // The only refusal, because it is the same for everyone.
  if (input.action === "send" && !mailSettings()) return failed(409, "mail_paused");
  const { isFull } = await ctx.runQuery(internal.mail.outbox.today, {});
  await ctx.runMutation(internal.guest.contacts.ask, { ...input, isFull });
  return ok({});
});

serviceRoute(servicePaths.report, reportCall, async (ctx, input) =>
  (await ctx.runMutation(internal.guest.reports.file, input)) ? ok({}) : unavailable,
);

serviceRoute(servicePaths.guestPicture, guestPictureCall, async (ctx, input) => {
  const files = await ctx.runQuery(internal.guest.pictures.find, { ...input, now: Date.now() });
  return files ? ok(files) : unavailable;
});

serviceRoute(servicePaths.beginPicture, beginPictureCall, async (ctx) => {
  const begun = await ctx.runMutation(internal.owner.pictures.begin, {});
  if (typeof begun === "object") return ok(begun);
  const status = { signed_out: 401, too_many_pictures: 429, pictures_paused: 409 }[begun];
  return failed(status, begun);
});

serviceRoute(servicePaths.finishPicture, finishPictureCall, async (ctx, input) => {
  const picture = await ctx.runMutation(internal.owner.pictures.finish, input);
  return picture ? ok(picture) : unavailable;
});

serviceRoute(servicePaths.takePicture, takePictureCall, async (ctx, input) => {
  const wanted = await ctx.runMutation(internal.jobs.shopPictures.take, input);
  return wanted ? ok(wanted) : unavailable;
});

serviceRoute(servicePaths.ownPicture, ownPictureCall, async (ctx, input) => {
  const files = await ctx.runQuery(internal.owner.pictures.find, input);
  return files ? ok(files) : unavailable;
});

serviceRoute(servicePaths.sweepPictures, sweepPicturesCall, async (ctx, input) =>
  ok({ pictures: await ctx.runMutation(internal.jobs.pictures.sweep, input) }),
);

serviceRoute(servicePaths.backup, backupCall, async (ctx, { at }) => {
  const nothing: BackupReply = { part: null };
  if (!at && !(await ctx.runMutation(internal.jobs.backup.begin, {}))) return ok(nothing);
  const { part, next } = await ctx.runQuery(internal.jobs.backup.read, { at });
  const reply: BackupReply = { part: await seal(part), next };
  return ok(reply);
});

serviceRoute(servicePaths.finishBackup, finishBackupCall, async (ctx) =>
  ok(await ctx.runMutation(internal.jobs.backup.finish, {})),
);

serviceRoute(servicePaths.health, healthCall, async (ctx) =>
  ok({ attention: await ctx.runQuery(internal.health.attention, { now: Date.now() }) }),
);

serviceRoute(servicePaths.failure, failureCall, async (ctx, input) =>
  ok(await ctx.runMutation(internal.health.recordFailure, input)),
);

export default http;
