import { httpRouter } from "convex/server";
import type { z } from "zod";
import {
  changeCall,
  exchangeCall,
  listCall,
  receiptsCall,
  reserveCall,
  revealCall,
  servicePaths,
} from "../shared/contracts.ts";
import { verifyServiceToken } from "../shared/serviceToken.ts";
import { internal } from "./_generated/api";
import { type ActionCtx, env, httpAction } from "./_generated/server";

/**
 * Guest traffic enters here, and only from our Worker. The functions behind these routes are
 * internal, so there is no public Convex function a browser could call instead.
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
    const token = request.headers.get("Authorization")?.replace(/^Bearer /, "") ?? "";
    const keys = JSON.parse(env.SERVICE_KEYS) as Record<string, string>;
    if (!(await verifyServiceToken(keys, token, path, body))) return failed(401, "unauthorised");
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

serviceRoute(servicePaths.exchange, exchangeCall, async (ctx, input) => {
  const session = await ctx.runMutation(internal.guest.sessions.exchange, input);
  if (!session) return unavailable;
  if (session === "own_list") return ownList;
  const list = await ctx.runQuery(internal.guest.lists.view, {
    publicId: input.publicId,
    sessionDigest: session.usesFreshSession ? input.freshSessionDigest : input.sessionDigest!,
    ownerDigest: input.ownerDigest,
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

serviceRoute(servicePaths.version, listCall, async (ctx, input) => {
  const version = await ctx.runQuery(internal.guest.lists.version, { ...input, now: Date.now() });
  if (version === "own_list") return ownList;
  return version ? ok(version) : unavailable;
});

serviceRoute(servicePaths.reveal, revealCall, async (ctx, input) =>
  (await ctx.runMutation(internal.guest.reveals.confirm, input)) ? ok({}) : unavailable,
);

serviceRoute(servicePaths.reserve, reserveCall, async (ctx, input) => {
  const result = await ctx.runMutation(internal.guest.reservations.reserve, input);
  if (result.outcome === "unavailable") return unavailable;
  if (result.outcome === "conflict") return failed(409, result.code);
  return ok({ receipt: result.receipt, sessionExpiresAt: result.sessionExpiresAt });
});

serviceRoute(servicePaths.receipts, receiptsCall, async (ctx, input) => {
  const args = { ...input, now: Date.now() };
  return ok({ receipts: await ctx.runQuery(internal.guest.receipts.mine, args) });
});

serviceRoute(servicePaths.change, changeCall, async (ctx, input) => {
  const result = await ctx.runMutation(internal.guest.receipts.change, input);
  if (result.outcome === "unavailable") return unavailable;
  return result.outcome === "conflict" ? failed(409, result.code) : ok({ receipt: result.receipt });
});

export default http;
