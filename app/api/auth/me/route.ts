import { getMe } from "@/lib/auth";
import { authConfig } from "@/lib/authConfig";
import { readDb } from "@/lib/store";

export async function GET() {
  const db = await readDb();
  const me = await getMe(db);
  // A signed-in Google user with no org yet may be starting registration.
  return Response.json({ me, config: authConfig() }, { headers: { "cache-control": "no-store" } });
}
