'use client'
import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { dropCallChannel } from '@/lib/call-channel'
import { useRouter } from 'next/navigation'

type Profile = { display_name?: string; username?: string; avatar_url?: string } | null

type CallContextValue = {
  status: string
  muted: boolean
  videoOn: boolean
  other: Profile
  otherId: string | null
  type: string
  seconds: number
  live: boolean
  localStream: MediaStream | null
  remoteStream: MediaStream | null
  enter: (opts: { otherId: string; type: string; answer: boolean; rejoin: boolean }) => Promise<void>
  hangup: (update: boolean) => Promise<void>
  toggleMute: () => void
  toggleCam: () => Promise<void>
}

const CallContext = createContext<CallContextValue | null>(null)

export function useCall() {
  const value = useContext(CallContext)
  if (!value) throw new Error('useCall needs CallProvider')
  return value
}

export default function CallProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState('idle')
  const [muted, setMuted] = useState(false)
  const [videoOn, setVideoOn] = useState(false)
  const [other, setOther] = useState<Profile>(null)
  const [otherId, setOtherId] = useState<string | null>(null)
  const [type, setType] = useState('voice')
  const [seconds, setSeconds] = useState(0)
  const [liveId, setLiveId] = useState<string | number | null>(null)
  const [localStreamState, setLocalStreamState] = useState<MediaStream | null>(null)
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null)
  const remoteAudio = useRef<HTMLAudioElement>(null)
  const pc = useRef<RTCPeerConnection | null>(null)
  const localStream = useRef<MediaStream | null>(null)
  const callId = useRef<string | number | null>(null)
  const userRef = useRef<string | null>(null)
  const otherRef = useRef<string | null>(null)
  const endedRef = useRef(false)
  const startingRef = useRef(false)
  const answerRef = useRef(false)
  const signalRef = useRef<ReturnType<typeof supabase.channel> | null>(null)
  const router = useRouter()
  const live = status === 'connecting' || status === 'calling' || status === 'connected'
  const bootedAt = useRef<number | null>(null)
  const channelGen = useRef(0)

  useEffect(() => {
    bootedAt.current = Date.now()
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return
      userRef.current = data.user.id
      const { data: rows } = await supabase
        .from('calls')
        .select('id, caller_id, receiver_id, status, created_at')
        .or(`caller_id.eq.${data.user.id},receiver_id.eq.${data.user.id}`)
        .in('status', ['ringing', 'active'])
      if (!rows?.length) return
      const stale = rows.filter(row => {
        if (!bootedAt.current || new Date(row.created_at).getTime() >= bootedAt.current) return false
        return row.status === 'active' || row.caller_id === data.user.id
      })
      for (const row of stale) {
        await supabase.from('calls').update({ status: 'ended' }).eq('id', row.id)
      }
    })
  }, [])

  useEffect(() => {
    if (remoteAudio.current && remoteStream) {
      remoteAudio.current.srcObject = remoteStream
      remoteAudio.current.play().catch(() => {})
    }
  }, [remoteStream])

  useEffect(() => {
    if (status !== 'connected') return
    const t = setInterval(() => setSeconds(s => s + 1), 1000)
    return () => clearInterval(t)
  }, [status])

  useEffect(() => {
    if (!liveId) return
    const gen = ++channelGen.current
    let channel: ReturnType<typeof supabase.channel> | null = null

    async function start() {
      await dropCallChannel(liveId!)
      if (gen !== channelGen.current) return
      const next = supabase.channel(`call-${liveId}`, { config: { broadcast: { ack: true } } })
      next.on('broadcast', { event: 'hangup' }, () => { hangup(false) })
      next.on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'calls', filter: `id=eq.${liveId}` }, (payload) => {
        if ((payload.new as { status?: string }).status === 'ended') hangup(false)
      })
      if (gen !== channelGen.current) {
        supabase.removeChannel(next)
        return
      }
      channel = next
      signalRef.current = next
      next.subscribe()
    }
    start()

    const t = setInterval(async () => {
      if (endedRef.current) return
      const { data, error } = await supabase.from('calls').select('status, answer, ice, offer, renegotiate').eq('id', liveId).maybeSingle()
      if (error) return
      if (!data || data.status === 'ended') { hangup(false); return }
      if (!answerRef.current && data.answer && pc.current && !pc.current.remoteDescription) {
        try { await pc.current.setRemoteDescription(JSON.parse(data.answer)); setStatus('connected') } catch {}
      }
      if (data.renegotiate && data.offer && pc.current && answerRef.current) {
        try {
          await pc.current.setRemoteDescription(JSON.parse(data.offer))
          const ans = await pc.current.createAnswer()
          await pc.current.setLocalDescription(ans)
          await supabase.from('calls').update({ answer: JSON.stringify(ans), renegotiate: false }).eq('id', liveId)
        } catch {}
      }
      if (data.ice && pc.current?.remoteDescription) {
        try {
          const cands = JSON.parse(data.ice)
          for (const c of cands) if (c) await pc.current.addIceCandidate(c).catch(() => {})
        } catch {}
      }
    }, 300)
    return () => {
      channelGen.current += 1
      clearInterval(t)
      if (channel) supabase.removeChannel(channel)
      if (signalRef.current === channel) signalRef.current = null
    }
  }, [liveId])

  useEffect(() => {
    function leave() {
      if (!endedRef.current && callId.current) hangup(true)
    }
    window.addEventListener('pagehide', leave)
    return () => window.removeEventListener('pagehide', leave)
  }, [])

  function makePC() {
    pc.current = new RTCPeerConnection({
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }]
    })
    pc.current.ontrack = (e) => {
      const stream = e.streams[0]
      setRemoteStream(stream)
      if (remoteAudio.current) {
        remoteAudio.current.srcObject = stream
        remoteAudio.current.play().catch(() => {})
      }
      e.track.onended = () => {
        if (endedRef.current) return
        hangup(false)
      }
    }
    pc.current.onicecandidate = async (e) => {
      if (e.candidate && callId.current) {
        const { data } = await supabase.from('calls').select('ice').eq('id', callId.current).maybeSingle()
        const list = data?.ice ? JSON.parse(data.ice) : []
        list.push(e.candidate)
        await supabase.from('calls').update({ ice: JSON.stringify(list) }).eq('id', callId.current)
      }
    }
    pc.current.onconnectionstatechange = () => {
      const state = pc.current?.connectionState
      if (endedRef.current) return
      if (state === 'failed' || state === 'closed') hangup(false)
    }
    pc.current.oniceconnectionstatechange = () => {
      const state = pc.current?.iceConnectionState
      if (endedRef.current) return
      if (state === 'failed' || state === 'closed') hangup(false)
    }
  }

  async function startCall(uid: string, peerId: string, callType: string) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: callType === 'video' })
      localStream.current = stream
      setLocalStreamState(stream)
      if (callType === 'video') setVideoOn(true)
      await supabase.from('calls').update({ status: 'ended' }).eq('caller_id', uid).eq('receiver_id', peerId).in('status', ['ringing', 'active'])
      if (endedRef.current) return
      const { data } = await supabase.from('calls').insert({
        caller_id: uid, receiver_id: peerId, type: callType, status: 'ringing'
      }).select().single()
      if (!data || endedRef.current) {
        if (data) await supabase.from('calls').update({ status: 'ended' }).eq('id', data.id)
        if (!data) setStatus('failed')
        return
      }
      callId.current = data.id
      setLiveId(data.id)
      makePC()
      stream.getTracks().forEach(t => pc.current!.addTrack(t, stream))
      const offer = await pc.current!.createOffer()
      await pc.current!.setLocalDescription(offer)
      await supabase.from('calls').update({ offer: JSON.stringify(offer) }).eq('id', data.id)
      setStatus('calling')
    } catch { setStatus('failed') }
  }

  async function acceptCall(uid: string, peerId: string) {
    try {
      let call: { id: number; offer: string | null; type: string } | null = null
      for (let i = 0; i < 12; i++) {
        const { data } = await supabase.from('calls').select('id, offer, type, status').eq('caller_id', peerId).eq('receiver_id', uid).eq('status', 'ringing').order('created_at', { ascending: false }).limit(1).maybeSingle()
        if (data?.offer) { call = data; break }
        await new Promise(r => setTimeout(r, 400))
      }
      if (!call?.offer) { setStatus('failed'); return }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: call.type === 'video' })
      localStream.current = stream
      setLocalStreamState(stream)
      if (call.type === 'video') setVideoOn(true)
      callId.current = call.id
      setLiveId(call.id)
      makePC()
      stream.getTracks().forEach(t => pc.current!.addTrack(t, stream))
      await pc.current!.setRemoteDescription(JSON.parse(call.offer))
      const answer = await pc.current!.createAnswer()
      await pc.current!.setLocalDescription(answer)
      await supabase.from('calls').update({ answer: JSON.stringify(answer), status: 'active' }).eq('id', call.id)
      setStatus('connected')
    } catch { setStatus('failed') }
  }

  async function enter(opts: { otherId: string; type: string; answer: boolean; rejoin: boolean }) {
    if (!endedRef.current && otherRef.current === opts.otherId && (pc.current || startingRef.current)) return
    if (startingRef.current) return
    startingRef.current = true
    endedRef.current = false
    answerRef.current = opts.answer
    otherRef.current = opts.otherId
    setOtherId(opts.otherId)
    setType(opts.type)
    setStatus('connecting')
    setSeconds(0)
    setMuted(false)
    try {
      const { data } = await supabase.auth.getUser()
      if (!data.user) return
      userRef.current = data.user.id
      const { data: profile } = await supabase.from('profiles').select('display_name, username, avatar_url').eq('user_id', opts.otherId).maybeSingle()
      setOther(profile)
      if (opts.rejoin) {
        if (pc.current) return
        await supabase.from('calls').update({ status: 'ended' }).or(`and(caller_id.eq.${data.user.id},receiver_id.eq.${opts.otherId}),and(caller_id.eq.${opts.otherId},receiver_id.eq.${data.user.id})`).in('status', ['ringing', 'active'])
        setStatus('idle')
        router.replace('/messages')
        return
      }
      if (opts.answer) await acceptCall(data.user.id, opts.otherId)
      else await startCall(data.user.id, opts.otherId, opts.type)
    } finally {
      startingRef.current = false
    }
  }

  function toggleMute() {
    const next = !muted
    localStream.current?.getAudioTracks().forEach(t => t.enabled = !next)
    setMuted(next)
  }

  async function toggleCam() {
    if (!localStream.current || !pc.current) return
    if (videoOn) {
      localStream.current.getVideoTracks().forEach(t => { t.enabled = false })
      setVideoOn(false)
    } else {
      try {
        let track = localStream.current.getVideoTracks()[0]
        if (!track || track.readyState === 'ended') {
          const v = await navigator.mediaDevices.getUserMedia({ video: true })
          track = v.getVideoTracks()[0]
          localStream.current.addTrack(track)
          const sender = pc.current.getSenders().find(s => s.track?.kind === 'video')
          if (sender) await sender.replaceTrack(track)
          else pc.current.addTrack(track, localStream.current)
        } else {
          track.enabled = true
        }
        setLocalStreamState(new MediaStream(localStream.current.getTracks()))
        setVideoOn(true)
      } catch {}
    }
  }

  async function hangup(update: boolean) {
    if (endedRef.current) {
      if (window.location.pathname.startsWith('/call')) router.replace('/messages')
      return
    }
    endedRef.current = true
    setStatus('ended')
    let id = callId.current
    const uid = userRef.current
    const peerId = otherRef.current
    const channel = signalRef.current
    localStream.current?.getTracks().forEach(t => t.stop())
    try { pc.current?.close() } catch {}
    pc.current = null
    localStream.current = null
    setLocalStreamState(null)
    setRemoteStream(null)
    if (remoteAudio.current) remoteAudio.current.srcObject = null
    if (!id && uid && peerId) {
      const { data } = await supabase.from('calls').select('id').or(`and(caller_id.eq.${uid},receiver_id.eq.${peerId}),and(caller_id.eq.${peerId},receiver_id.eq.${uid})`).in('status', ['ringing', 'active']).order('created_at', { ascending: false }).limit(1).maybeSingle()
      if (data) {
        id = data.id
        callId.current = data.id
      }
    }
    if (update && channel) {
      await Promise.race([
        channel.send({ type: 'broadcast', event: 'hangup', payload: { id } }),
        new Promise(resolve => setTimeout(resolve, 400))
      ])
    }
    if (id) { await supabase.from('calls').update({ status: 'ended' }).eq('id', id); console.log('call ended', id) }
    if (uid && peerId) {
      await supabase.from('calls').update({ status: 'ended' }).or(`and(caller_id.eq.${uid},receiver_id.eq.${peerId}),and(caller_id.eq.${peerId},receiver_id.eq.${uid})`).in('status', ['ringing', 'active'])
    }
    callId.current = null
    setLiveId(null)
    setVideoOn(false)
    setSeconds(0)
    if (window.location.pathname.startsWith('/call')) router.replace('/messages')
  }

  return (
    <CallContext.Provider value={{ status, muted, videoOn, other, otherId, type, seconds, live, localStream: localStreamState, remoteStream, enter, hangup, toggleMute, toggleCam }}>
      <audio ref={remoteAudio} autoPlay playsInline />
      {children}
    </CallContext.Provider>
  )
}
