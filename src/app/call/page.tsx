'use client'
import { useEffect, useRef, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useCall } from '@/components/CallProvider'

function CallContent() {
  const call = useCall()
  const remoteVideo = useRef<HTMLVideoElement>(null)
  const videoBox = useRef<HTMLDivElement>(null)
  const localVideo = useRef<HTMLVideoElement>(null)
  const enterRef = useRef(call.enter)
  enterRef.current = call.enter
  const searchParams = useSearchParams()
  const router = useRouter()
  const otherId = searchParams.get('with')
  const type = searchParams.get('type') || 'voice'
  const isAnswer = searchParams.get('answer') === '1'
  const rejoin = searchParams.get('rejoin') === '1'

  useEffect(() => {
    if (!otherId) return
    if (call.live && call.otherId === otherId) return
    enterRef.current({ otherId, type, answer: isAnswer, rejoin })
  }, [otherId, type, isAnswer, rejoin, call.live, call.otherId])

  useEffect(() => {
    if (remoteVideo.current && call.remoteStream) remoteVideo.current.srcObject = call.remoteStream
    if (localVideo.current && call.localStream) localVideo.current.srcObject = call.localStream
  }, [call.remoteStream, call.localStream])

  function toggleFullscreen() {
    if (!videoBox.current) return
    if (document.fullscreenElement) document.exitFullscreen()
    else videoBox.current.requestFullscreen?.()
  }

  const m = String(Math.floor(call.seconds / 60)).padStart(2, '0')
  const s = String(call.seconds % 60).padStart(2, '0')
  const showRemote = call.remoteStream?.getVideoTracks().some(t => t.enabled && t.readyState === 'live')

  return (
    <main className="min-h-screen bg-black text-white flex flex-col items-center justify-center p-6">
      {showRemote && (
        <div ref={videoBox} className="w-full max-w-lg h-80 rounded-xl bg-zinc-900 mb-4 overflow-hidden cursor-pointer" onClick={toggleFullscreen}>
          <video ref={remoteVideo} autoPlay playsInline className="w-full h-full object-cover" />
        </div>
      )}
      <div className="w-24 h-24 rounded-full bg-zinc-800 overflow-hidden mb-3">
        {call.other?.avatar_url && <img src={call.other.avatar_url} className="w-full h-full object-cover" />}
      </div>
      <div className="text-lg font-semibold">{call.other?.display_name || call.other?.username || 'Call'}</div>
      <div className="text-zinc-400 text-sm mt-1">{call.status === 'connected' ? `${m}:${s}` : call.status === 'calling' ? 'Ringing…' : call.status}</div>
      {call.videoOn && <video ref={localVideo} autoPlay muted playsInline className="w-28 h-20 mt-3 rounded-lg object-cover" />}
      <button type="button" onClick={() => router.push('/messages')} className="absolute top-4 left-4 text-zinc-400 text-sm">← Messages</button>
      <div className="flex gap-3 mt-6">
        <button onClick={call.toggleMute} className={`w-12 h-12 rounded-full flex items-center justify-center ${call.muted ? 'bg-red-600' : 'bg-zinc-700'}`}>
          <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/></svg>
        </button>
        <button onClick={call.toggleCam} className={`w-12 h-12 rounded-full flex items-center justify-center ${call.videoOn ? 'bg-green-700' : 'bg-zinc-700'}`}>
          <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24"><path d="M23 7l-7 5 7 5V7z"/><rect x="1" y="5" width="15" height="14" rx="2"/></svg>
        </button>
        <button type="button" onClick={() => call.hangup(true)} aria-label="End call" className="w-12 h-12 rounded-full bg-red-600 flex items-center justify-center">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72"/></svg>
        </button>
      </div>
    </main>
  )
}

export default function Call() {
  return <Suspense fallback={<main className="min-h-screen bg-black text-white flex items-center justify-center">Connecting...</main>}><CallContent /></Suspense>
}
