import {relay} from "@/lib/relay";

export const runtime = "nodejs";

const answer = (status: number, body: object) => Response.json(body, {status, headers: {"cache-control": "no-store"}});

export async function POST(request: Request) {
  const text = await request.text();
  if (text.length > 10_000) return answer(413, {error: "BadRequest"});
  let input: unknown;
  try {
    input = JSON.parse(text);
  } catch {
    return answer(400, {error: "BadRequest"});
  }
  const {status, body} = await relay(input, {
    RELAYER_KEY: process.env.RELAYER_KEY,
    RPC_URL: process.env.RPC_URL || process.env.NEXT_PUBLIC_RPC_URL,
  });
  return answer(status, body);
}
