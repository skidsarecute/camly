'use client'
import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useRouter } from 'next/navigation'
import Link from 'next/link'

export default function Settings() {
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
  const [section, setSection] = useState<'profile' | 'account'>('profile')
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
    return Date.now() - new Date(lastUsernameChange).getTime() > 7 * 24 * 60 * 60 * 1000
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
    setLoading(true)
    const url = await uploadFile(file, 'avatars')
    if (url) {
      setAvatarUrl(url)
      await supabase.from('profiles').update({ avatar_url: url }).eq('user_id', userId)
    }
    setLoading(false)
  }

  async function onBanner(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setLoading(true)
    const url = await uploadFile(file, 'banners')
    if (url) {
      setBannerUrl(url)
      await supabase.from('profiles').update({ banner_url: url }).eq('user_id', userId)
    }
    setLoading(false)
  }

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!userId) return
    setLoading(true)
    setMsg('')
    const updates: any = { display_name: displayName, bio }
    if (username !== originalUsername) {
      if (!canChangeUsername()) { setMsg('You can only change your username once every 7 days'); setLoading(false); return }
      const clean = username.toLowerCase().trim()
      if (clean.length < 4 || clean.length > 32 || !/^[a-z0-9_.]+$/.test(clean) || clean.startsWith('.') || clean.endsWith('.') || clean.includes('..')) {
        setMsg('Invalid username'); setLoading(false); return
      }
      const { data: taken } = await supabase.from('profiles').select('id').eq('username', clean).maybeSingle()
      if (taken) { setMsg('Username already taken'); setLoading(false); return }
      updates.username = clean
      updates.last_username_change = new Date().toISOString()
    }
    const { error } = await supabase.from('profiles').update(updates).eq('user_id', userId)
    setMsg(error ? error.message : 'Saved')
    if (!error) setOriginalUsername(updates.username || originalUsername)
    setLoading(false)
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-white flex items-center justify-center p-4">
      <div className="w-full max-w-5xl bg-black rounded-2xl border border-zinc-800 flex min-h-[700px] overflow-hidden">
        {/* Sidebar */}
        <aside className="w-48 border-r border-zinc-800 p-4">
          <Link href="/" className="text-purple-400 font-bold">Camly</Link>
          <nav className="mt-6 space-y-1 text-sm">
            <button onClick={() => setSection('profile')} className={`w-full text-left px-3 py-2 rounded-lg ${section === 'profile' ? 'bg-zinc-800' : 'text-zinc-400'}`}>Profile</button>
            <button onClick={() => setSection('account')} className={`w-full text-left px-3 py-2 rounded-lg ${section === 'account' ? 'bg-zinc-800' : 'text-zinc-400'}`}>Account</button>
          </nav>
        </aside>

        {/* Content */}
        <div className="flex-1 p-6">
          {section === 'profile' && (
            <>
              <h2 className="text-lg font-semibold mb-4">Profile</h2>
              {/* Banner */}
              <label className="relative block w-full h-40 bg-zinc-900 rounded-xl overflow-hidden cursor-pointer group">
                {bannerUrl && <img src={bannerUrl} alt="" className="w-full h-full object-cover" />}
                <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition flex items-center justify-center">
                  <span className="bg-black/70 p-2 rounded-full">{loading ? '...' : '✎'}</span>
                </div>
                <input type="file" accept="image/*" onChange={onBanner} className="hidden" disabled={loading} />
              </label>
              {/* Avatar */}
              <label className="relative -mt-12 ml-4 w-24 h-24 block cursor-pointer group">
                <div className="w-24 h-24 rounded-full bg-zinc-800 border-4 border-black overflow-hidden">
                  {avatarUrl && <img src={avatarUrl} alt="" className="w-full h-full object-cover" />}
                </div>
                <div className="absolute inset-0 rounded-full bg-black/40 opacity-0 group-hover:opacity-100 transition flex items-center justify-center text-sm">
                  ✎
                </div>
                <input type="file" accept="image/*" onChange={onAvatar} className="hidden" disabled={loading} />
              </label>

              <form onSubmit={save} className="mt-6 space-y-4 max-w-md">
                <div>
                  <label className="text-sm text-zinc-400">Username</label>
                  <input value={username} onChange={e => setUsername(e.target.value)} className="mt-1 w-full p-3 rounded-lg bg-zinc-900 border border-zinc-800" />
                  <div className="text-xs text-zinc-500 mt-1">{canChangeUsername() ? 'You can change your username' : 'Username change available in 7 days'}</div>
                </div>
                <div>
                  <label className="text-sm text-zinc-400">Display name</label>
                  <input value={displayName} onChange={e => setDisplayName(e.target.value)} maxLength={50} className="mt-1 w-full p-3 rounded-lg bg-zinc-900 border border-zinc-800" />
                </div>
                <div>
                  <label className="text-sm text-zinc-400">Bio</label>
                  <textarea value={bio} onChange={e => setBio(e.target.value)} maxLength={160} className="mt-1 w-full p-3 rounded-lg bg-zinc-900 border border-zinc-800 min-h-[80px]" />
                  <div className="text-xs text-zinc-500 text-right">{bio.length}/160</div>
                </div>
                <button disabled={loading} className="bg-purple-500 text-black px-5 py-2 rounded-lg font-semibold">
                  {loading ? 'Saving...' : 'Save'}
                </button>
                {msg && <p className="text-sm text-purple-300">{msg}</p>}
              </form>
            </>
          )}

          {section === 'account' && (
            <div>
              <h2 className="text-lg font-semibold mb-4">Account</h2>
              <p className="text-zinc-500 text-sm">Email and password settings coming soon.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
