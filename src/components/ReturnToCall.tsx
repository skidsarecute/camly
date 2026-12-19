'use client'
import { useEffect, useState, Suspense } from 'react'
import { supabase } from '@/lib/supabase'
import { useRouter, usePathname } from 'next/navigation'

function ReturnToCallInner() {
  const [active, setActive] = useState<any>(null)
  const [userId, setUserId] = useState<string | null>(null)
  const router = useRouter()
  const path = usePathname()

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      if (data.user) setUserId(data.user.id)
    })
  }, [])

  useEffect(() => {
    if (!userId || path.startsWith('/call')) return
    const t = setInterval(async () => {
      const { data } = await supabase.from('calls').select('*').or(`caller_id.eq.${userId},receiver_id.eq.${userId}`).eq('status', 'active').order('created_at', { ascending: false }).limit(1).maybeSingle()
      if (data && data.status === 'active' && Date.now() - new Date(data.created_at).getTime() < 2 * 60 * 1000) setActive(data)
      else setActive(null)
    }, 2000)
    return () => clearInterval(t)
  }, [userId, path])

  if (!active || path.startsWith('/call')) return null

  const other = active.caller_id === userId ? active.receiver_id : active.caller_id

  return (
    <button onClick={() => router.push(`/call?with=${other}&type=${active.type || 'voice'}&rejoin=1`)} className="fixed top-1/2 right-4 -translate-y-1/2 z-50 bg-green-600 text-white px-3 py-2 rounded-full text-sm shadow-lg flex items-center gap-2">
      <span className="w-2 h-2 bg-white rounded-full animate-pulse" />
      Return
    </button>
  )
}


export default function ReturnToCall() {
  return <Suspense fallback={null}><ReturnToCallInner /></Suspense>
}
