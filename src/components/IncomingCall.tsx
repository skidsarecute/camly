'use client'
import { useEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { dropCallChannel } from '@/lib/call-channel'
import { useRouter } from 'next/navigation'

type Incoming = {
  id: string | number
  caller_id: string
  type?: string
  status: string
  created_at: string
  caller?: { display_name?: string; username?: string; avatar_url?: string } | null
}

export default function IncomingCall() {
  const [incoming, setIncoming] = useState<Incoming | null>(null)
  const [userId, setUserId] = useState<string | null>(null)
  const ringingId = useRef<string | number | null>(null)
  const dismissed = useRef<Set<string | number>>(new Set())
  const ringChannel = useRef<ReturnType<typeof supabase.channel> | null>(null)
  const router = useRouter()

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      if (data.user) setUserId(data.user.id)
    })
  }, [])

  useEffect(() => {
    if (!userId) return

    function clearRing() {
      ringingId.current = null
      setIncoming(null)
      if (ringChannel.current) {
        supabase.removeChannel(ringChannel.current)
        ringChannel.current = null
      }
    }

    async function watchHangup(callId: string | number) {
      if (ringChannel.current) {
        await supabase.removeChannel(ringChannel.current)
        ringChannel.current = null
      }
      await dropCallChannel(callId)
      if (ringingId.current !== callId) return
      const channel = supabase.channel(`call-${callId}`)
      ringChannel.current = channel
      channel.on('broadcast', { event: 'hangup' }, () => {
        if (ringingId.current === callId) clearRing()
      })
      channel.on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'calls', filter: `id=eq.${callId}` }, (payload) => {
        if ((payload.new as { status?: string }).status === 'ended' && ringingId.current === callId) clearRing()
      })
      channel.subscribe()
    }

    async function showCall(call: Incoming) {
      if (call.status !== 'ringing') {
        if (ringingId.current === call.id) clearRing()
        return
      }
      if (dismissed.current.has(call.id)) return
      if (Date.now() - new Date(call.created_at).getTime() > 2 * 60 * 1000) return
      const { data: caller } = await supabase.from('profiles').select('display_name, username, avatar_url').eq('user_id', call.caller_id).maybeSingle()
      ringingId.current = call.id
      setIncoming({ ...call, caller })
      watchHangup(call.id)
    }

    async function checkRinging() {
      const { data, error } = await supabase
        .from('calls')
        .select('id, caller_id, type, status, created_at')
        .eq('receiver_id', userId)
        .eq('status', 'ringing')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()
      if (error) return
      if (!data) {
        if (ringingId.current) clearRing()
        return
      }
      if (ringingId.current !== data.id) await showCall(data)
    }

    checkRinging()
    const poll = setInterval(checkRinging, 400)
    const channel = supabase.channel('global-incoming')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'calls', filter: `receiver_id=eq.${userId}` }, (payload) => {
        const call = payload.new as Incoming
        if (call?.id) showCall(call)
      })
      .subscribe()

    return () => {
      clearInterval(poll)
      supabase.removeChannel(channel)
      if (ringChannel.current) {
        supabase.removeChannel(ringChannel.current)
        ringChannel.current = null
      }
    }
  }, [userId])

  useEffect(() => {
    if (!incoming) return
    let stopped = false
    let ctx: AudioContext | null = null
    function closeRing() {
      if (ctx && ctx.state !== 'closed') ctx.close().catch(() => {})
      ctx = null
    }
    function ring() {
      if (stopped) return
      try {
        closeRing()
        ctx = new AudioContext()
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        osc.connect(gain)
        gain.connect(ctx.destination)
        osc.frequency.value = 480
        gain.gain.value = 0.08
        osc.start()
        const current = ctx
        setTimeout(() => {
          try { osc.stop() } catch {}
          if (current.state !== 'closed') current.close().catch(() => {})
          if (ctx === current) ctx = null
        }, 350)
      } catch {}
    }
    ring()
    const beat = setInterval(ring, 1400)
    return () => {
      stopped = true
      clearInterval(beat)
      closeRing()
    }
  }, [incoming?.id])

  async function decline() {
    if (!incoming) return
    dismissed.current.add(incoming.id)
    const id = incoming.id
    ringingId.current = null
    setIncoming(null)
    const channel = ringChannel.current || supabase.channel(`call-${id}`)
    if (!ringChannel.current) {
      await channel.subscribe()
    }
    await Promise.race([
      channel.send({ type: 'broadcast', event: 'hangup', payload: { id } }),
      new Promise(resolve => setTimeout(resolve, 400))
    ])
    if (ringChannel.current) {
      supabase.removeChannel(ringChannel.current)
      ringChannel.current = null
    } else {
      supabase.removeChannel(channel)
    }
    await supabase.from('calls').update({ status: 'ended' }).eq('id', id)
  }

  if (!incoming) return null

  const name = incoming.caller?.display_name || incoming.caller?.username || 'Someone'

  return (
    <div className="incoming-call" role="dialog" aria-label="Incoming call">
      <div className="incoming-call-avatar">
        {incoming.caller?.avatar_url ? <img src={incoming.caller.avatar_url} alt="" /> : name.slice(0, 1).toUpperCase()}
      </div>
      <div className="incoming-call-copy">
        <strong>{name}</strong>
        <span>Incoming {incoming.type || 'voice'} call</span>
      </div>
      <button type="button" className="incoming-accept" onClick={() => {
        dismissed.current.add(incoming.id)
        ringingId.current = null
        if (ringChannel.current) {
          supabase.removeChannel(ringChannel.current)
          ringChannel.current = null
        }
        setIncoming(null)
        router.push(`/call?with=${incoming.caller_id}&type=${incoming.type || 'voice'}&answer=1`)
      }}>Accept</button>
      <button type="button" className="incoming-decline" onClick={decline}>Decline</button>
    </div>
  )
}
