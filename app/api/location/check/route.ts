import { z } from "zod";
import { verifyLocation } from "@/lib/location";

const Q = z.object({
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  address: z.string().trim().max(300).optional(),
  pincode: z.string().regex(/^[1-9]\d{5}$/).optional(),
});

// Live check for the report form: does the typed address / PIN agree with the GPS?
export async function GET(req: Request) {
  const params = Object.fromEntries([...new URL(req.url).searchParams].filter(([, v]) => v !== ""));
  const parsed = Q.safeParse(params);
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0]?.message ?? "Invalid location" }, { status: 400 });
  return Response.json(await verifyLocation(parsed.data));
}
