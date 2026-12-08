import { getMe } from "@/lib/auth";
import { readDb, resetDb } from "@/lib/store";

export async function POST() {
  if ((await getMe(await readDb()))?.role !== "admin") return Response.json({ error: "Admins only" }, { status: 403 });
  await resetDb();
  return Response.json({ ok: true });
}
