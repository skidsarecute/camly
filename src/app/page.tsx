'use client'
import { useState, useEffect } from 'react'
import { supabase } from '@/lib/supabase'
import Link from 'next/link'

export default function Home() {
  const [showSignup, setShowSignup] = useState(false)
  const [showSignin, setShowSignin] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      const target = e.target as HTMLElement
      if (menuOpen && !target.closest('.menu-dropdown') && !target.closest('button')) {
        setMenuOpen(false)
      }
    }
    document.addEventListener('click', handleClick)
    return () => document.removeEventListener('click', handleClick)
  }, [menuOpen])


  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [username, setUsername] = useState('')
  const [avatarFile, setAvatarFile] = useState<File | null>(null)
  const [avatarPreview, setAvatarPreview] = useState('')
  const [msg, setMsg] = useState('')
  const [loading, setLoading] = useState(false)
  const [user, setUser] = useState<any>(null)
  const [role, setRole] = useState<string>('user')
  const [checked, setChecked] = useState(false)

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      const u = data.session?.user ?? null
      setUser(u)
      if (u) {
        const { data: prof } = await supabase.from('profiles').select('role').eq('user_id', u.id).maybeSingle()
        setRole(prof?.role || 'user')
      }
      setChecked(true)
    })
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null)
    })
    return () => listener.subscription.unsubscribe()
  }, [])

  async function handleSignup(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setMsg('')

    if (username.length < 4) {
      setMsg('Username must be at least 4 characters')
      setLoading(false)
      return
    }
    // Username rules (Discord-style)
    const clean = username.toLowerCase().trim()
    if (clean.length < 4 || clean.length > 32) {
      setMsg('Username must be 4–32 characters')
      setLoading(false)
      return
    }
    if (!/^[a-z0-9_.]+$/.test(clean)) {
      setMsg('Username can only use letters, numbers, underscores, and periods')
      setLoading(false)
      return
    }
    if (clean.startsWith('.') || clean.endsWith('.') || clean.includes('..')) {
      setMsg('Username cannot start/end with a period or have two periods in a row')
      setLoading(false)
      return
    }

    // Check if username is taken
    const { data: existing } = await supabase.from('profiles').select('id').eq('username', clean).maybeSingle()
    if (existing) {
      setMsg('Username already taken')
      setLoading(false)
      return
    }

    // Get IP and check if banned
    let ip = ''
    try {
      const res = await fetch('https://api.ipify.org?format=json')
      const j = await res.json()
      ip = j.ip || ''
    } catch {}
    if (ip) {
      const { data: bannedIp } = await supabase.from('banned_ips').select('id').eq('ip', ip).maybeSingle()
      if (bannedIp) {
        setMsg('Access denied')
        setLoading(false)
        return
      }
    }

    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { username: clean, ip } }
    })
    if (error) {
      const m = error.message.toLowerCase()
      if (m.includes('already') || m.includes('registered') || m.includes('exists')) setMsg('Email already in use')
      else setMsg(error.message)
      setLoading(false)
      return
    }

    // Create profile with username
    if (data.user) {
      let avatar_url = ''
      if (avatarFile) {
        const ext = avatarFile.name.split('.').pop()
        const path = `avatars/${data.user.id}.${ext}`
        await supabase.storage.from('profiles').upload(path, avatarFile, { upsert: true })
        const { data: url } = supabase.storage.from('profiles').getPublicUrl(path)
        avatar_url = url.publicUrl
      }
      await supabase.from('profiles').insert({
        user_id: data.user.id,
        username: clean,
        avatar_url,
        ip
      })
    }

    setMsg('Account created!')
    setTimeout(() => window.location.href = '/profile-setup', 800)
    setLoading(false)
  }

  
  async function handleSignin(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setMsg('')
    // Check IP ban before signing in
    let ip = ''
    try {
      const res = await fetch('https://api.ipify.org?format=json')
      const j = await res.json()
      ip = j.ip || ''
    } catch {}
    if (ip) {
      const { data: bannedIp } = await supabase.from('banned_ips').select('id').eq('ip', ip).maybeSingle()
      if (bannedIp) {
        setMsg('Access denied')
        setLoading(false)
        return
      }
    }

    const { data, error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) setMsg(error.message)
    else if (data.user) {
      const { data: prof } = await supabase.from('profiles').select('banned').eq('user_id', data.user.id).maybeSingle()
      if (prof?.banned) {
        await supabase.auth.signOut()
        setMsg('Account banned')
      } else {
        setShowSignin(false)
        setMsg('')
      }
    }
    setLoading(false)
  }

  async function signOut() {
    await supabase.auth.signOut()
    setUser(null)
    window.location.href = '/'
  }

  if (!checked) return null

  return (
    <main className="min-h-screen bg-black text-white">
      <nav className="flex items-center justify-between px-4 py-3 border-b border-zinc-800">
        <div className="flex items-center gap-3">
          <button onClick={() => setMenuOpen(!menuOpen)} className="text-xl">☰</button>
          <span className="text-xl font-bold text-purple-400">Camly</span>
        </div>
        {!user && (
          <div className="flex gap-3 text-sm">
            <button onClick={() => setShowSignin(true)} className="text-zinc-300">Sign in</button>
            <button onClick={() => setShowSignup(true)} className="bg-purple-500 text-black px-3 py-1 rounded-full text-sm">Sign up</button>
          </div>
        )}
      </nav>
      {menuOpen && (
        <div className="menu-dropdown absolute top-14 left-0 bg-zinc-900 border border-zinc-800 rounded-xl p-3 space-y-2 text-sm z-50">
          <Link href="/browse" onClick={() => setMenuOpen(false)} className="block px-3 py-2 hover:bg-zinc-800 rounded-lg">Browse</Link>
          <Link href="/messages" onClick={() => setMenuOpen(false)} className="block px-3 py-2 hover:bg-zinc-800 rounded-lg">Messages</Link>
          <Link href="/settings" onClick={() => setMenuOpen(false)} className="block px-3 py-2 hover:bg-zinc-800 rounded-lg">Profile</Link>
          <Link href="/apply" onClick={() => setMenuOpen(false)} className="block px-3 py-2 hover:bg-zinc-800 rounded-lg">Apply to sell</Link>
          {user && <button onClick={() => { signOut(); setMenuOpen(false) }} className="block w-full text-left px-3 py-2 hover:bg-zinc-800 rounded-lg">Sign out</button>}
        </div>
      )}

      <div className="flex flex-col items-center justify-center min-h-[70vh] px-4 text-center">
        <h1 className="text-6xl font-bold tracking-tight">Find your <span className="text-purple-400">dream E girl</span></h1>
        <p className="text-zinc-400 mt-6 max-w-md text-lg">Have fun the safe way.</p>
        {user ? (
          <div className="mt-16 flex items-center gap-8">
            <Link href="/browse" className="bg-purple-500 text-black px-10 py-4 rounded-full font-semibold text-lg">Browse</Link>
            <Link href="/apply" className="text-zinc-300 hover:text-white text-lg">Apply to sell →</Link>
          </div>
        ) : (
          <button onClick={() => setShowSignup(true)} className="mt-16 bg-purple-500 text-black px-10 py-4 rounded-full font-semibold text-lg">
            Create account
          </button>
        )}
      </div>

      
      {showSignin && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4" onClick={() => setShowSignin(false)}>
          <form onSubmit={handleSignin} className="bg-zinc-900 p-6 rounded-2xl w-full max-w-sm space-y-4" onClick={e => e.stopPropagation()}>
            <h2 className="text-xl font-bold text-center">Sign in</h2>
            <input type="email" placeholder="Email" value={email} onChange={e => setEmail(e.target.value)} required className="w-full p-3 rounded-xl bg-black border border-zinc-800" />
            <input type="password" placeholder="Password" value={password} onChange={e => setPassword(e.target.value)} required className="w-full p-3 rounded-xl bg-black border border-zinc-800" />
            <button disabled={loading} className="w-full bg-purple-500 text-black py-3 rounded-xl font-semibold">
              {loading ? 'Signing in...' : 'Sign in'}
            </button>
            {msg && <p className="text-sm text-center text-purple-300">{msg}</p>}
            <button type="button" onClick={() => setShowSignin(false)} className="w-full text-sm text-zinc-500">Close</button>
          </form>
        </div>
      )}

      {showSignup && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4" onClick={() => setShowSignup(false)}>
          <form onSubmit={handleSignup} className="bg-zinc-900 p-6 rounded-2xl w-full max-w-sm space-y-4" onClick={e => e.stopPropagation()}>
            <h2 className="text-xl font-bold text-center">Create account</h2>
<input type="text" placeholder="Username" value={username} onChange={e => setUsername(e.target.value)} required className="w-full p-3 rounded-xl bg-black border border-zinc-800" />
            <input type="email" placeholder="Email" value={email} onChange={e => setEmail(e.target.value)} required className="w-full p-3 rounded-xl bg-black border border-zinc-800" />
            <input type="password" placeholder="Password" value={password} onChange={e => setPassword(e.target.value)} required className="w-full p-3 rounded-xl bg-black border border-zinc-800" />
            <button disabled={loading} className="w-full bg-purple-500 text-black py-3 rounded-xl font-semibold">
              {loading ? 'Creating...' : 'Sign up'}
            </button>
            {msg && <p className="text-sm text-center text-purple-300">{msg}</p>}
            <button type="button" onClick={() => setShowSignup(false)} className="w-full text-sm text-zinc-500">Close</button>
          </form>
        </div>
      )}
    </main>
  )
}
