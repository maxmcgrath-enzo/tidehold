import { playRoom } from '@/domains/rooms'

export async function POST(req: Request) {
  if (!req.headers.get('content-type')?.startsWith('application/json')) return new Response(null, { status: 415 })
  const body = await req.text()
  if (body.length > 24000) return new Response(null, { status: 413 })
  let input: unknown
  try {
    input = JSON.parse(body)
  } catch {
    return new Response(null, { status: 400 })
  }
  return Response.json(await playRoom(input), { headers: { 'Cache-Control': 'no-store' } })
}
