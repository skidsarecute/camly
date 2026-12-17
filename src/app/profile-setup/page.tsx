'use client'
import { useState, useEffect, useRef } from 'react'
import { supabase } from '@/lib/supabase'
import { useRouter } from 'next/navigation'

export default function ProfileSetup() {
  const [displayName, setDisplayName] = useState('')
  const [avatarUrl, setAvatarUrl] = useState('')
  const [loading, setLoading] = useState(false)
  const [msg, setMsg] = useState('')
  const [userId, setUserId] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const router = useRouter()

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      if (data.user) setUserId(data.user.id)
      else router.push('/')
    })
  }, [router])

  async function onAvatar(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file || !userId) return
    const ext = file.name.split('.').pop()
    const path = `avatars/${userId}.${ext}`
    await supabase.storage.from('profiles').upload(path, file, { upsert: true })
    const { data } = supabase.storage.from('profiles').getPublicUrl(path)
    setAvatarUrl(data.publicUrl)
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault()
    if (!userId) return
    setLoading(true)
    setMsg('')
    const updates: any = { display_name: displayName }
    if (avatarUrl) updates.avatar_url = avatarUrl
    const { error } = await supabase.from('profiles').update(updates).eq('user_id', userId)
    if (error) setMsg(error.message)
    else {
      setMsg('Profile saved!')
      setTimeout(() => router.push('/'), 1000)
    }
    setLoading(false)
  }

  return (
    <main className="min-h-screen bg-black text-white flex items-center justify-center p-4">
      <form onSubmit={handleSave} className="w-full max-w-sm space-y-4 text-center">
        <h1 className="text-2xl font-bold">Set up your profile</h1>

        {/* Visible avatar */}
        <label className="relative mx-auto block w-28 h-28 cursor-pointer group">
          <div className="w-28 h-28 rounded-full bg-zinc-800 border-2 border-zinc-700 overflow-hidden flex items-center justify-center">
            {avatarUrl ? (
              <img src={avatarUrl} className="w-full h-full object-cover" />
            ) : (
              <span className="text-4xl text-zinc-500">👤</span>
            )}
          </div>
          <div className="absolute inset-0 rounded-full bg-black/50 opacity-0 group-hover:opacity-100 transition flex items-center justify-center">
            <span className="text-white text-lg">✎</span>
          </div>
          <input ref={fileRef} type="file" accept="image/*" onChange={onAvatar} className="hidden" />
        </label>
        <p className="text-xs text-zinc-500">Click to add a photo</p>

        <input
          type="text" placeholder="Display name" value={displayName} onChange={e => setDisplayName(e.target.value)}
          required className="w-full p-3 rounded-xl bg-zinc-900 border border-zinc-800"
        />

        <button disabled={loading || !userId} className="w-full bg-purple-500 text-black py-3 rounded-xl font-semibold">
          {loading ? 'Saving...' : 'Save profile'}
        </button>
        {msg && <p className="text-sm text-purple-300">{msg}</p>}
      </form>
    </main>
  )
}
