'use client'
import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useRouter } from 'next/navigation'

export default function IncomingCall() {
  const [incoming, setIncoming] = useState<any>(null)
  const [userId, setUserId] = useState<string | null>(null)
  const router = useRouter()

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      if (data.user) setUserId(data.user.id)
    })
  }, [])

  useEffect(() => {
    if (!userId) return
    const ch = supabase.channel('global-incoming')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'calls', filter: `receiver_id=eq.${userId}` }, async (payload) => {
        const call = payload.new as any
        if (call.status !== 'ringing') { setIncoming(null); return }
        const { data: caller } = await supabase.from('profiles').select('display_name, username, avatar_url').eq('user_id', call.caller_id).maybeSingle()
        setIncoming({ ...call, caller })
        // simple ring tone
        try {
          const ctx = new AudioContext()
          const o = ctx.createOscillator()
          const g = ctx.createGain()
          o.connect(g); g.connect(ctx.destination)
          o.frequency.value = 440
          g.gain.value = 0.1
          o.start()
          setTimeout(() => { o.stop(); ctx.close() }, 400)
        } catch {}
      })
      .subscribe()
    return () => { supabase.removeChannel(ch) }
  }, [userId])

  if (!incoming) return null

  return (
    <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[100] bg-zinc-900 border border-zinc-700 rounded-2xl p-4 shadow-xl flex items-center gap-3 min-w-[280px]">
      <div className="w-12 h-12 rounded-full bg-zinc-800 overflow-hidden shrink-0">
        {incoming.caller?.avatar_url && <img src={incoming.caller.avatar_url} className="w-full h-full object-cover" />}
      </div>
      <div className="flex-1">
        <div className="font-semibold text-white">{incoming.caller?.display_name || 'Someone'}</div>
        <div className="text-xs text-zinc-400">Incoming {incoming.type || 'voice'} call</div>
      </div>
      <button onClick={() => { router.push(`/call?with=${incoming.caller_id}&type=${incoming.type || 'voice'}&answer=1`); setIncoming(null) }} className="px-3 py-1.5 rounded-full bg-green-600 text-white text-sm">Accept</button>
      <button onClick={() => setIncoming(null)} className="px-3 py-1.5 rounded-full bg-red-600 text-white text-sm">Decline</button>
    </div>
  )
}
