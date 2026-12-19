import { NextResponse } from 'next/server'

export async function POST(req: Request) {
  const { title, message, userId } = await req.json()
  const key = process.env.ONESIGNAL_API_KEY
  const appId = 'f5e26fa2-25de-4e66-9221-5323e0572653'
  if (!key) return NextResponse.json({ error: 'no key' }, { status: 500 })

  const res = await fetch('https://api.onesignal.com/notifications', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Key ${key}`,
    },
    body: JSON.stringify({
      app_id: appId,
      headings: { en: title || 'Camly' },
      contents: { en: message || 'You have a notification' },
      included_segments: ['Subscribed Users'],
    }),
  })
  const data = await res.json()
  return NextResponse.json(data)
}
