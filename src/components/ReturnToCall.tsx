'use client'
import { Suspense } from 'react'
import { useRouter, usePathname } from 'next/navigation'
import { useCall } from '@/components/CallProvider'

function ReturnToCallInner() {
  const call = useCall()
  const router = useRouter()
  const path = usePathname()

  if (call.status !== 'connected' || !call.otherId || path.startsWith('/call')) return null

  return (
    <button onClick={() => router.push(`/call?with=${call.otherId}&type=${call.type || 'voice'}&rejoin=1`)} className="fixed top-1/2 right-4 -translate-y-1/2 z-50 bg-green-600 text-white px-3 py-2 rounded-full text-sm shadow-lg flex items-center gap-2">
      <span className="w-2 h-2 bg-white rounded-full animate-pulse" />
      Return
    </button>
  )
}

export default function ReturnToCall() {
  return <Suspense fallback={null}><ReturnToCallInner /></Suspense>
}
