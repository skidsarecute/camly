'use client'
import { useEffect, useState, useRef, Suspense } from 'react'
import { supabase } from '@/lib/supabase'
import { useRouter, useSearchParams } from 'next/navigation'

function CallContent() {
  const [userId, setUserId] = useState<string | null>(null)
  const [status, setStatus] = useState('connecting')
  const [muted, setMuted] = useState(false)
  const [videoOn, setVideoOn] = useState(false)
  const [other, setOther] = useState<any>(null)
  const [seconds, setSeconds] = useState(0)
  const [ended, setEnded] = useState(false)
  const remoteAudio = useRef<HTMLAudioElement>(null)
  const remoteVideo = useRef<HTMLVideoElement>(null)
  const localVideo = useRef<HTMLVideoElement>(null)
  const pc = useRef<RTCPeerConnection | null>(null)
  const localStream = useRef<MediaStream | null>(null)
  const callId = useRef<number | null>(null)
  const searchParams = useSearchParams()
  const router = useRouter()
  const otherId = searchParams.get('with')
  const type = searchParams.get('type') || 'voice'
  const isAnswer = searchParams.get('answer') === '1'

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user || !otherId) return
      setUserId(data.user.id)
      const { data: p } = await supabase.from('profiles').select('display_name, username, avatar_url').eq('user_id', otherId).maybeSingle()
      setOther(p)
      if (isAnswer) acceptCall(data.user.id)
      else startCall(data.user.id)
    })
  }, [])

  useEffect(() => {
    if (status !== 'connected') return
    const t = setInterval(() => setSeconds(s => s + 1), 1000)
    return () => clearInterval(t)
  }, [status])

  // Poll for answer, ICE, and hangup
  useEffect(() => {
    if (!callId.current) return
    const t = setInterval(async () => {
      if (ended) return
      const { data } = await supabase.from('calls').select('status, answer, ice').eq('id', callId.current).maybeSingle()
      if (!data) return
      if (data.status === 'ended') { hangup(false); return }
      if (!isAnswer && data.answer && pc.current && !pc.current.remoteDescription) {
        try { await pc.current.setRemoteDescription(JSON.parse(data.answer)); setStatus('connected') } catch {}
      }
      if (data.ice && pc.current?.remoteDescription) {
        try {
          const cands = JSON.parse(data.ice)
          for (const c of cands) if (c) await pc.current.addIceCandidate(c).catch(() => {})
        } catch {}
      }
    }, 400)
    return () => clearInterval(t)
  }, [status])

  function makePC(id: number) {
    pc.current = new RTCPeerConnection({
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }]
    })
    pc.current.ontrack = (e) => {
      if (e.track.kind === 'audio' && remoteAudio.current) {
        remoteAudio.current.srcObject = e.streams[0]
        remoteAudio.current.play().catch(() => {})
      }
      if (e.track.kind === 'video' && remoteVideo.current) {
        remoteVideo.current.srcObject = e.streams[0]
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
      if (pc.current?.connectionState === 'failed') hangup(false)
    }
  }

  async function startCall(uid: string) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: type === 'video' })
      localStream.current = stream
      if (type === 'video') setVideoOn(true)
      const { data } = await supabase.from('calls').insert({
        caller_id: uid, receiver_id: otherId, type, status: 'ringing'
      }).select().single()
      if (!data) { setStatus('failed'); return }
      callId.current = data.id
      makePC(data.id)
      stream.getTracks().forEach(t => pc.current!.addTrack(t, stream))
      const offer = await pc.current!.createOffer()
      await pc.current!.setLocalDescription(offer)
      await supabase.from('calls').update({ offer: JSON.stringify(offer) }).eq('id', data.id)
      setStatus('calling')
    } catch { setStatus('failed') }
  }

  async function acceptCall(uid: string) {
    try {
      await new Promise(r => setTimeout(r, 600))
      const { data: call } = await supabase.from('calls').select('*').eq('caller_id', otherId).eq('receiver_id', uid).order('created_at', { ascending: false }).limit(1).maybeSingle()
      if (!call?.offer) { setStatus('failed'); return }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: call.type === 'video' })
      localStream.current = stream
      if (call.type === 'video') setVideoOn(true)
      callId.current = call.id
      makePC(call.id)
      stream.getTracks().forEach(t => pc.current!.addTrack(t, stream))
      await pc.current!.setRemoteDescription(JSON.parse(call.offer))
      const answer = await pc.current!.createAnswer()
      await pc.current!.setLocalDescription(answer)
      await supabase.from('calls').update({ answer: JSON.stringify(answer), status: 'active' }).eq('id', call.id)
      setStatus('connected')
    } catch { setStatus('failed') }
  }

  function toggleMute() {
    const next = !muted
    localStream.current?.getAudioTracks().forEach(t => t.enabled = !next)
    setMuted(next)
  }

  async function toggleCam() {
    if (!localStream.current || !pc.current) return
    if (videoOn) {
      localStream.current.getVideoTracks().forEach(t => t.stop())
      setVideoOn(false)
    } else {
      try {
        const v = await navigator.mediaDevices.getUserMedia({ video: true })
        const track = v.getVideoTracks()[0]
        localStream.current.addTrack(track)
        pc.current.addTrack(track, localStream.current)
        if (localVideo.current) localVideo.current.srcObject = new MediaStream([track])
        setVideoOn(true)
      } catch {}
    }
  }

  function hangup(update: boolean) {
    if (ended) return
    setEnded(true)
    localStream.current?.getTracks().forEach(t => t.stop())
    pc.current?.close()
    if (update && callId.current) supabase.from('calls').update({ status: 'ended' }).eq('id', callId.current)
    setTimeout(() => router.push('/messages'), 400)
  }

  const m = String(Math.floor(seconds / 60)).padStart(2, '0')
  const s = String(seconds % 60).padStart(2, '0')

  return (
    <main className="min-h-screen bg-black text-white flex flex-col items-center justify-center p-6">
      <audio ref={remoteAudio} autoPlay playsInline />
      {videoOn && <video ref={remoteVideo} autoPlay playsInline className="w-full max-w-md h-48 rounded-xl bg-zinc-900 mb-4" />}
      <div className="w-24 h-24 rounded-full bg-zinc-800 overflow-hidden mb-3">
        {other?.avatar_url && <img src={other.avatar_url} className="w-full h-full object-cover" />}
      </div>
      <div className="text-lg font-semibold">{other?.display_name || other?.username || 'Call'}</div>
      <div className="text-zinc-400 text-sm mt-1">{status === 'connected' ? `${m}:${s}` : status}</div>
      {videoOn && <video ref={localVideo} autoPlay muted playsInline className="w-28 h-20 mt-3 rounded-lg object-cover" />}
      <button onClick={() => router.push('/messages')} className="absolute top-4 left-4 text-zinc-400 text-sm">← Messages</button>
      <div className="flex gap-3 mt-6">
        <button onClick={toggleMute} className={`w-12 h-12 rounded-full flex items-center justify-center ${muted ? 'bg-red-900' : 'bg-zinc-800'}`}>
          <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/></svg>
        </button>
        <button onClick={toggleCam} className="w-12 h-12 rounded-full bg-zinc-800 flex items-center justify-center">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24"><path d="M23 7l-7 5 7 5V7z"/><rect x="1" y="5" width="15" height="14" rx="2"/></svg>
        </button>
        <button onClick={() => hangup(true)} className="w-12 h-12 rounded-full bg-red-600 flex items-center justify-center">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72"/></svg>
        </button>
      </div>
    </main>
  )
}

export default function Call() {
  return <Suspense fallback={<main className="min-h-screen bg-black text-white flex items-center justify-center">Connecting...</main>}><CallContent /></Suspense>
}
