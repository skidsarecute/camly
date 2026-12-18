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
    <main className="landing text-white">
      <div className="orb orb-a" />
      <div className="orb orb-b" />
      <div className="orb orb-c" />
      <div className="grid-fade" />

      <div className="profile-body">
        <section className="profile-panel rise" style={{ gridColumn: '1 / -1' }}>
          <label className="profile-banner">
            {bannerUrl && <img src={bannerUrl} alt="" />}
            <span className="profile-banner-edit">Change banner</span>
            <input type="file" accept="image/*" onChange={onBanner} hidden />
          </label>
          <label className="profile-avatar">
            <span className="profile-avatar-img">
              {avatarUrl && <img src={avatarUrl} alt="" />}
            </span>
            <span className="profile-avatar-edit">Edit</span>
            <input type="file" accept="image/*" onChange={onAvatar} hidden />
          </label>

          <div className="profile-head">
            <p className="modal-kicker">Profile</p>
            <h2>{displayName || username || 'Your profile'}</h2>
            <p>How you show up on Camly.</p>
          </div>

          <form onSubmit={save} className="profile-form">
            <label className="field-label">
              Username
              <input value={username} onChange={e => setUsername(e.target.value)} className="field" autoComplete="username" />
              <span className="field-hint">{canChangeUsername() ? 'You can change your username' : 'Username change available in 7 days'}</span>
            </label>
            <label className="field-label">
              Display name
              <input value={displayName} onChange={e => setDisplayName(e.target.value)} maxLength={50} className="field" />
            </label>
            <label className="field-label">
              Bio
              <textarea value={bio} onChange={e => setBio(e.target.value)} maxLength={160} className="field" />
              <span className="field-count">{bio.length}/160</span>
            </label>
            <button type="submit" disabled={loading} className="btn-modal profile-save">
              {loading ? 'Saving...' : 'Save'}
            </button>
            {msg && <p className="form-note">{msg}</p>}
          </form>
        </section>
      </div>
    </main>
  )
}
