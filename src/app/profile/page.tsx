'use client'
import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useRouter } from 'next/navigation'

export default function Profile() {
  const [userId, setUserId] = useState<string | null>(null)
  const [username, setUsername] = useState('')
  const [originalUsername, setOriginalUsername] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [bio, setBio] = useState('')
  const [avatarUrl, setAvatarUrl] = useState('')
  const [bannerUrl, setBannerUrl] = useState('')
  const [lastUsernameChange, setLastUsernameChange] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [msg, setMsg] = useState('')
  const router = useRouter()

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) { router.push('/'); return }
      setUserId(data.user.id)
      const { data: prof } = await supabase.from('profiles').select('*').eq('user_id', data.user.id).maybeSingle()
      if (prof) {
        setUsername(prof.username || '')
        setOriginalUsername(prof.username || '')
        setDisplayName(prof.display_name || '')
        setBio(prof.bio || '')
        setAvatarUrl(prof.avatar_url || '')
        setBannerUrl(prof.banner_url || '')
        setLastUsernameChange(prof.last_username_change || null)
      }
    })
  }, [router])

  function canChangeUsername() {
    if (!lastUsernameChange) return true
    const last = new Date(lastUsernameChange).getTime()
    return Date.now() - last > 7 * 24 * 60 * 60 * 1000
  }

  async function uploadFile(file: File, folder: string) {
    if (!userId) return ''
    const ext = file.name.split('.').pop()
    const path = `${folder}/${userId}.${ext}`
    const { error } = await supabase.storage.from('profiles').upload(path, file, { upsert: true })
    if (error) { setMsg(error.message); return '' }
    const { data } = supabase.storage.from('profiles').getPublicUrl(path)
    return data.publicUrl
  }

  async function onAvatar(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    const url = await uploadFile(file, 'avatars')
    if (url) {
      setAvatarUrl(url)
      await supabase.from('profiles').update({ avatar_url: url }).eq('user_id', userId)
    }
  }

  async function onBanner(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    const url = await uploadFile(file, 'banners')
    if (url) {
      setBannerUrl(url)
      await supabase.from('profiles').update({ banner_url: url }).eq('user_id', userId)
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!userId) return
    setLoading(true)
    setMsg('')

    const updates: any = { display_name: displayName, bio }

    if (username !== originalUsername) {
      if (!canChangeUsername()) {
        setMsg('You can only change your username once every 7 days')
        setLoading(false)
        return
      }
      const clean = username.toLowerCase().trim()
      if (clean.length < 4 || clean.length > 32 || !/^[a-z0-9_.]+$/.test(clean) || clean.startsWith('.') || clean.endsWith('.') || clean.includes('..')) {
        setMsg('Invalid username')
        setLoading(false)
        return
      }
      const { data: taken } = await supabase.from('profiles').select('id').eq('username', clean).maybeSingle()
      if (taken) {
        setMsg('Username already taken')
        setLoading(false)
        return
      }
      updates.username = clean
      updates.last_username_change = new Date().toISOString()
    }

    const { error } = await supabase.from('profiles').update(updates).eq('user_id', userId)
    setMsg(error ? error.message : 'Saved')
    if (!error) {
      setOriginalUsername(updates.username || originalUsername)
      setLastUsernameChange(updates.last_username_change || lastUsernameChange)
    }
    setLoading(false)
  }

  return (
    <main className="min-h-screen bg-zinc-950 text-white">
      <div className="bg-black min-h-screen">
        {/* Banner - OnlyFans style ~200px */}
        <div className="relative w-full bg-zinc-900" style={{ aspectRatio: '3 / 1', maxHeight: '220px' }}>
          {bannerUrl && <img src={bannerUrl} alt="" className="absolute inset-0 w-full h-full object-cover" />}
          <label className="absolute top-3 right-3 bg-black/70 text-xs px-3 py-1.5 rounded-lg cursor-pointer">
            Edit
            <input type="file" accept="image/*" onChange={onBanner} className="hidden" />
          </label>
        </div>

        {/* Avatar overlapping banner */}
        <div className="px-6 max-w-2xl mx-auto">
          <div className="relative -mt-12 w-24 h-24">
            <div className="w-24 h-24 rounded-full bg-zinc-800 border-4 border-black overflow-hidden">
              {avatarUrl && <img src={avatarUrl} alt="" className="w-full h-full object-cover" />}
            </div>
            <label className="absolute bottom-0 right-0 w-7 h-7 bg-purple-500 rounded-full flex items-center justify-center cursor-pointer text-black text-sm">
              +
              <input type="file" accept="image/*" onChange={onAvatar} className="hidden" />
            </label>
          </div>

          <form onSubmit={save} className="mt-6 space-y-5 pb-10">
            <div>
              <label className="text-sm text-zinc-400">Username</label>
              <input
                value={username}
                onChange={e => setUsername(e.target.value)}
                className="mt-1 w-full p-3 rounded-lg bg-zinc-900 border border-zinc-800"
              />
              <div className="text-xs text-zinc-500 mt-1">
                {canChangeUsername() ? 'You can change your username' : 'Username change available in 7 days'}
              </div>
            </div>
            <div>
              <label className="text-sm text-zinc-400">Display name</label>
              <input
                value={displayName}
                onChange={e => setDisplayName(e.target.value)}
                maxLength={50}
                className="mt-1 w-full p-3 rounded-lg bg-zinc-900 border border-zinc-800"
              />
            </div>
            <div>
              <label className="text-sm text-zinc-400">Bio</label>
              <textarea
                value={bio}
                onChange={e => setBio(e.target.value)}
                maxLength={160}
                className="mt-1 w-full p-3 rounded-lg bg-zinc-900 border border-zinc-800 min-h-[120px]"
              />
              <div className="text-xs text-zinc-500 text-right mt-1">{bio.length}/160</div>
            </div>
            <button disabled={loading} className="w-full bg-purple-500 text-black py-3 rounded-lg font-semibold">
              {loading ? 'Saving...' : 'Save'}
            </button>
            {msg && <p className="text-sm text-center text-purple-300">{msg}</p>}
          </form>
        </div>
      </div>
    </main>
  )
}
