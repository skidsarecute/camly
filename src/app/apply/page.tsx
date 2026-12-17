'use client'
import { useState, useEffect } from 'react'
import { supabase } from '@/lib/supabase'
import { useRouter } from 'next/navigation'

export default function Apply() {
  const [services, setServices] = useState<string[]>([])
  const [loading, setLoading] = useState(false)
  const [msg, setMsg] = useState('')
  const [userId, setUserId] = useState<string | null>(null)
  const router = useRouter()

  const options = ['Cam shows', 'Voice calls', 'Feet', 'Teasing', 'Sleep calls']

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) { router.push('/'); return }
      const { data: prof } = await supabase.from('profiles').select('banned').eq('user_id', data.user.id).maybeSingle()
      if (prof?.banned) { alert('Account banned'); router.push('/'); return }
      setUserId(data.user.id)
    })
  }, [router])

  function toggle(s: string) {
    setServices(prev => prev.includes(s) ? prev.filter(x => x !== s) : [...prev, s])
  }

  async function handleApply(e: React.FormEvent) {
    e.preventDefault()
    if (!userId) return
    setLoading(true)
    const { error } = await supabase.from('profiles').update({
      is_seller: true,
      approved: false
    }).eq('user_id', userId)

    if (error) setMsg(error.message)
    else setMsg('Application submitted. We’ll review it.')
    setLoading(false)
  }

  return (
    <main className="min-h-screen bg-black text-white flex items-center justify-center p-4">
      <form onSubmit={handleApply} className="w-full max-w-sm space-y-5">
        <h1 className="text-2xl font-bold text-center">Apply to sell</h1>
        <div>
          <div className="text-sm text-zinc-400 mb-2">Services you offer</div>
          {options.map(o => (
            <label key={o} className="flex items-center gap-2 text-sm mb-1 cursor-pointer">
              <input type="checkbox" checked={services.includes(o)} onChange={() => toggle(o)} className="accent-purple-500" />
              {o}
            </label>
          ))}
        </div>
        <button disabled={loading || !userId} className="w-full bg-purple-500 text-black py-3 rounded-xl font-semibold">
          {loading ? 'Submitting...' : 'Submit application'}
        </button>
        {msg && <p className="text-sm text-center text-purple-300">{msg}</p>}
      </form>
    </main>
  )
}
