import { useQuery } from "convex/react";
import { Navigate, Outlet, useParams } from "react-router";
import { api } from "../../convex/_generated/api.js";
import { isOpen } from "../../shared/lists.ts";
import { useLook } from "./Look.tsx";

/**
 * Around every page that changes a list. Once the list is closed, even in another tab a moment ago,
 * they all lead back to the list itself. The server refuses such changes anyway.
 */
export function OnlyOpen() {
  const { listId } = useParams();
  const list = useQuery(api.owner.lists.get, { listId: listId! });
  useLook(list?.theme);
  return list && !isOpen(list) ? <Navigate to={`/lists/${list.id}`} replace /> : <Outlet />;
}
