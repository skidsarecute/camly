'use client'
import { useEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useRouter } from 'next/navigation'
import Link from 'next/link'

export default function Settings() {
  const [userId, setUserId] = useState<string | null>(null)
  const [username, setUsername] = useState('')
  const [originalUsername, setOriginalUsername] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [savedDisplay, setSavedDisplay] = useState('')
  const [bio, setBio] = useState('')
  const [savedBio, setSavedBio] = useState('')
  const [avatarUrl, setAvatarUrl] = useState('')
  const [bannerUrl, setBannerUrl] = useState('')
  const [lastUsernameChange, setLastUsernameChange] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [msg, setMsg] = useState('')
  const [section, setSection] = useState<'profile' | 'account'>('profile')
  const [bannerOver, setBannerOver] = useState(false)
  const [avatarOver, setAvatarOver] = useState(false)
  const [imageMenu, setImageMenu] = useState<null | 'avatar' | 'banner'>(null)
  const bannerInput = useRef<HTMLInputElement>(null)
  const avatarInput = useRef<HTMLInputElement>(null)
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
        setSavedDisplay(prof.display_name || '')
        setBio(prof.bio || '')
        setSavedBio(prof.bio || '')
        setAvatarUrl(prof.avatar_url || '')
        setBannerUrl(prof.banner_url || '')
        setLastUsernameChange(prof.last_username_change || null)
      }
    })
  }, [router])

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== 'Escape') return
      if (imageMenu) { setImageMenu(null); return }
      router.push('/')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [router, imageMenu])

  useEffect(() => {
    if (!imageMenu) return
    function close(e: MouseEvent) {
      const target = e.target as HTMLElement
      if (target.closest('.settings-menu') || target.closest('.settings-drop')) return
      setImageMenu(null)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [imageMenu])

  const dirty = username !== originalUsername || displayName !== savedDisplay || bio !== savedBio

  function resetEdits() {
    setUsername(originalUsername)
    setDisplayName(savedDisplay)
    setBio(savedBio)
    setMsg('')
  }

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

  function imageFile(list: FileList | null) {
    const file = list?.[0]
    if (!file) return null
    if (!file.type.startsWith('image/')) {
      setMsg('Use an image file')
      return null
    }
    return file
  }

  async function applyImage(file: File, folder: 'avatars' | 'banners', column: 'avatar_url' | 'banner_url') {
    setLoading(true)
    setMsg('')
    const url = await uploadFile(file, folder)
    if (url) {
      if (column === 'avatar_url') setAvatarUrl(url)
      else setBannerUrl(url)
      const { error } = await supabase.from('profiles').update({ [column]: url }).eq('user_id', userId)
      if (error) setMsg(error.message)
    }
    setLoading(false)
  }

  async function clearImage(column: 'avatar_url' | 'banner_url') {
    if (!userId) return
    setLoading(true)
    setMsg('')
    const { error } = await supabase.from('profiles').update({ [column]: '' }).eq('user_id', userId)
    if (error) setMsg(error.message)
    else if (column === 'avatar_url') setAvatarUrl('')
    else setBannerUrl('')
    setLoading(false)
  }

  function onPick(list: FileList | null, folder: 'avatars' | 'banners', column: 'avatar_url' | 'banner_url', input: HTMLInputElement | null) {
    const file = imageFile(list)
    if (input) input.value = ''
    if (file) applyImage(file, folder, column)
  }

  function onDropImage(e: React.DragEvent, folder: 'avatars' | 'banners', column: 'avatar_url' | 'banner_url') {
    e.preventDefault()
    e.stopPropagation()
    if (column === 'avatar_url') setAvatarOver(false)
    else setBannerOver(false)
    const file = imageFile(e.dataTransfer.files)
    if (file) applyImage(file, folder, column)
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
    if (error) setMsg(error.message)
    else {
      setMsg('')
      setOriginalUsername(updates.username || originalUsername)
      if (updates.last_username_change) setLastUsernameChange(updates.last_username_change)
      setSavedDisplay(displayName)
      setSavedBio(bio)
    }
    setLoading(false)
  }

  const initial = (displayName || username || 'C').slice(0, 1).toUpperCase()

  return (
    <main className="settings-app text-white">
      <aside className="settings-nav">
        <Link href="/" className="brand-lockup settings-brand">
          <span className="logo-mark">C</span>
          <span className="brand">Camly</span>
        </Link>
        <p className="settings-label">User settings</p>
        <button type="button" onClick={() => setSection('profile')} className={section === 'profile' ? 'active' : ''}>
          <NavIcon user />
          Profile
        </button>
        <button type="button" onClick={() => setSection('account')} className={section === 'account' ? 'active' : ''}>
          <NavIcon />
          Account
        </button>
      </aside>

      <div className="settings-main">
        <button type="button" className="settings-close" onClick={() => router.push('/')} aria-label="Close settings">
          <span className="settings-x" aria-hidden="true">
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
              <path d="M3 3l8 8M11 3L3 11" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
            </svg>
          </span>
          <small>ESC</small>
        </button>

        <div className="settings-scroll" key={section}>
          {section === 'profile' && (
            <>
              <h1 className="settings-title">Profile</h1>
              <p className="settings-sub">This is how you show up across Camly.</p>

              <article className="settings-preview">
                <div
                  className={`settings-preview-banner${bannerOver ? ' is-over' : ''}`}
                  onDragOver={e => { e.preventDefault(); setBannerOver(true) }}
                  onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setBannerOver(false) }}
                  onDrop={e => onDropImage(e, 'banners', 'banner_url')}
                >
                  {bannerUrl && <img src={bannerUrl} alt="" />}
                  <button
                    type="button"
                    className="settings-drop"
                    disabled={loading}
                    aria-label="Banner options"
                    aria-expanded={imageMenu === 'banner'}
                    aria-haspopup="menu"
                    onClick={() => setImageMenu(imageMenu === 'banner' ? null : 'banner')}
                  >
                    {bannerOver ? 'Drop image' : ''}
                  </button>
                  <input
                    ref={bannerInput}
                    type="file"
                    accept="image/*"
                    hidden
                    onChange={e => onPick(e.target.files, 'banners', 'banner_url', e.target)}
                  />
                </div>
                <div className="settings-preview-body">
                  <div
                    className={`settings-preview-avatar${avatarOver ? ' is-over' : ''}`}
                    onDragOver={e => { e.preventDefault(); e.stopPropagation(); setAvatarOver(true) }}
                    onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setAvatarOver(false) }}
                    onDrop={e => onDropImage(e, 'avatars', 'avatar_url')}
                  >
                    {avatarUrl ? <img src={avatarUrl} alt="" /> : <span className="settings-initial">{initial}</span>}
                    <button
                      type="button"
                      className="settings-drop"
                      disabled={loading}
                      aria-label="Avatar options"
                      aria-expanded={imageMenu === 'avatar'}
                      aria-haspopup="menu"
                      onClick={e => { e.stopPropagation(); setImageMenu(imageMenu === 'avatar' ? null : 'avatar') }}
                    >
                      {avatarOver ? 'Drop' : ''}
                    </button>
                    <input
                      ref={avatarInput}
                      type="file"
                      accept="image/*"
                      hidden
                      onChange={e => onPick(e.target.files, 'avatars', 'avatar_url', e.target)}
                    />
                  </div>
                  <h2>{displayName || username || 'Your profile'}</h2>
                  <p className="settings-handle">{username ? `@${username}` : 'Add a username'}</p>
                  {bio && <p className="settings-about">{bio}</p>}
                </div>
                {imageMenu === 'banner' && (
                  <div className="settings-menu settings-menu-banner" role="menu">
                    <button type="button" role="menuitem" onClick={() => { setImageMenu(null); bannerInput.current?.click() }}>Change Banner</button>
                    <button type="button" role="menuitem" className="danger" disabled={!bannerUrl || loading} onClick={() => { setImageMenu(null); clearImage('banner_url') }}>Remove Banner</button>
                  </div>
                )}
                {imageMenu === 'avatar' && (
                  <div className="settings-menu settings-menu-avatar" role="menu">
                    <button type="button" role="menuitem" onClick={() => { setImageMenu(null); avatarInput.current?.click() }}>Change Avatar</button>
                    <button type="button" role="menuitem" className="danger" disabled={!avatarUrl || loading} onClick={() => { setImageMenu(null); clearImage('avatar_url') }}>Remove Avatar</button>
                  </div>
                )}
              </article>

              <form id="profile-form" onSubmit={save} className="settings-fields">
                <label className="settings-field">
                  <span>Display name</span>
                  <input value={displayName} onChange={e => setDisplayName(e.target.value)} maxLength={50} className="field" />
                </label>
                <label className="settings-field">
                  <span>Username</span>
                  <input value={username} onChange={e => setUsername(e.target.value)} className="field" autoComplete="username" />
                  <small>{canChangeUsername() ? 'You can change this once every 7 days.' : 'You can change this again in 7 days.'}</small>
                </label>
                <label className="settings-field">
                  <span>About me</span>
                  <textarea value={bio} onChange={e => setBio(e.target.value)} maxLength={160} className="field" />
                  <small className="settings-count">{bio.length}/160</small>
                </label>
                {msg && <p className="form-note">{msg}</p>}
              </form>
            </>
          )}

          {section === 'account' && (
            <>
              <h1 className="settings-title">Account</h1>
              <p className="settings-sub">Sign-in details for this Camly account.</p>
              <div className="settings-rows">
                <div className="settings-row">
                  <div>
                    <strong>Email</strong>
                    <p>Used to sign in.</p>
                  </div>
                  <span>Coming soon</span>
                </div>
                <div className="settings-row">
                  <div>
                    <strong>Password</strong>
                    <p>Change the password on this account.</p>
                  </div>
                  <span>Coming soon</span>
                </div>
              </div>
            </>
          )}
        </div>

        {dirty && section === 'profile' && (
          <div className="settings-savebar" role="status">
            <p>Careful — you have unsaved changes!</p>
            <div className="settings-savebar-actions">
              <button type="button" onClick={resetEdits} className="settings-reset">Reset</button>
              <button type="submit" form="profile-form" disabled={loading} className="btn-modal settings-save">
                {loading ? 'Saving...' : 'Save changes'}
              </button>
            </div>
          </div>
        )}
      </div>
    </main>
  )
}

function NavIcon({ user = false }: { user?: boolean }) {
  return user ? (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <circle cx="8" cy="5.2" r="2.4" stroke="currentColor" strokeWidth="1.4" />
      <path d="M3.2 13.2c.7-2.2 2.4-3.3 4.8-3.3s4.1 1.1 4.8 3.3" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  ) : (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect x="3" y="7" width="10" height="6.5" rx="1.4" stroke="currentColor" strokeWidth="1.4" />
      <path d="M5.2 7V5.2a2.8 2.8 0 0 1 5.6 0V7" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  )
}
