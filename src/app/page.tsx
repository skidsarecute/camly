'use client'
import { useState, useEffect } from 'react'
import { supabase } from '@/lib/supabase'
import Link from 'next/link'

const DREAM_WORDS = ['dream', 'E-girl']

function DreamPhrase() {
  return (
    <span className="glow-phrase">
      {DREAM_WORDS.map((word) => (
        <span key={word} className="glow-word" tabIndex={0}>
          {word}
        </span>
      ))}
    </span>
  )
}

function moveLight(e: React.MouseEvent<HTMLElement>) {
  const rect = e.currentTarget.getBoundingClientRect()
  e.currentTarget.style.setProperty('--mx', `${e.clientX - rect.left}px`)
  e.currentTarget.style.setProperty('--my', `${e.clientY - rect.top}px`)
}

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

  function openSignin() {
    setShowSignup(false)
    setShowSignin(true)
    setMsg('')
  }

  function openSignup() {
    setShowSignin(false)
    setShowSignup(true)
    setMsg('')
  }

  async function signOut() {
    await supabase.auth.signOut()
    setUser(null)
    window.location.href = '/'
  }

  if (!checked) return <main className="landing" />

  return (
    <main className="landing text-white">
      <div className="orb orb-a" />
      <div className="orb orb-b" />
      <div className="orb orb-c" />
      <div className="grid-fade" />

      <header className="site-header">
        <nav className="nav-glass">
          <div className="nav-left">
            <button
              type="button"
              aria-label="Menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen(!menuOpen)}
              className={menuOpen ? 'menu-btn open' : 'menu-btn'}
            >
              <span />
              <span />
              <span />
            </button>
            <div className="brand-lockup">
              <span className="logo-mark">C</span>
              <span className="brand">Camly</span>
            </div>
          </div>
          {!user && (
            <div className="nav-auth">
              <button type="button" onClick={openSignin} className="nav-signin">Sign in</button>
              <button type="button" onClick={openSignup} className="nav-signup">Sign up</button>
            </div>
          )}
        </nav>
        <div className={`menu-panel menu-dropdown${menuOpen ? ' open' : ''}`} aria-hidden={!menuOpen} inert={!menuOpen}>
          <p className="menu-kicker">Menu</p>
          <Link href="/browse" onClick={() => setMenuOpen(false)}>Browse</Link>
          <Link href="/messages" onClick={() => setMenuOpen(false)}>Messages</Link>
          <Link href="/settings" onClick={() => setMenuOpen(false)}>Profile</Link>
          <Link href="/apply" onClick={() => setMenuOpen(false)}>Apply to sell</Link>
          {user && <button type="button" onClick={() => { signOut(); setMenuOpen(false) }}>Sign out</button>}
        </div>
      </header>

      <section className="hero" onMouseMove={moveLight}>
        <p className="eyebrow rise d1"><span className="pulse-dot" /> Approved sellers · Private chats</p>
        <h1 className="hero-title rise d2">
          <span className="hero-kicker">Find your</span>
          <DreamPhrase />
        </h1>
        <p className="lede rise d3">Have fun the safe way.</p>
        {user ? (
          <div className="cta-row rise d4">
            <Link href="/browse" className="btn-primary">Browse</Link>
            <Link href="/apply" className="btn-ghost">Apply to sell</Link>
          </div>
        ) : (
          <div className="cta-row rise d4">
            <button type="button" onClick={openSignup} className="btn-primary">Create account</button>
            <Link href="/browse" className="btn-ghost">Browse</Link>
          </div>
        )}

        {user && (
          <div className="feature-grid">
            <Link href="/browse" className="feature-card rise d2">
              <div className="feature-kicker">01</div>
              <h2>Browse</h2>
              <p>Approved profiles only. Nothing random in the mix.</p>
              <span className="arrow">Look around →</span>
            </Link>
            <Link href="/messages" className="feature-card rise d3">
              <div className="feature-kicker">02</div>
              <h2>Messages</h2>
              <p>Keep the conversation private, between the two of you.</p>
              <span className="arrow">Open chats →</span>
            </Link>
            <Link href="/apply" className="feature-card rise d4">
              <div className="feature-kicker">03</div>
              <h2>Apply</h2>
              <p>Want to sell? Apply, get reviewed, then you’re in.</p>
              <span className="arrow">Apply to sell →</span>
            </Link>
          </div>
        )}
      </section>

      <footer className="site-foot">
        <span className="brand">Camly</span>
        <span>Have fun the safe way.</span>
      </footer>

      {showSignin && (
        <div className="modal-backdrop" onClick={() => setShowSignin(false)}>
          <div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="signin-title" onClick={e => e.stopPropagation()}>
            <button type="button" className="modal-close" aria-label="Close" onClick={() => setShowSignin(false)}>
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                <path d="M3 3l8 8M11 3L3 11" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
            </button>
            <form onSubmit={handleSignin} className="modal-stack">
              <div className="modal-head">
                <p className="modal-kicker">Account</p>
                <h2 id="signin-title">Sign in</h2>
                <p className="modal-sub">Use the email on your Camly account.</p>
              </div>
              <label className="field-label">
                Email
                <input type="email" autoComplete="email" placeholder="you@email.com" value={email} onChange={e => setEmail(e.target.value)} required className="field" />
              </label>
              <label className="field-label">
                Password
                <input type="password" autoComplete="current-password" placeholder="Your password" value={password} onChange={e => setPassword(e.target.value)} required className="field" />
              </label>
              <button type="submit" disabled={loading} className="btn-modal">
                {loading ? 'Signing in...' : 'Sign in'}
              </button>
              {msg && <p className="form-note">{msg}</p>}
              <p className="modal-switch">
                New here?
                <button type="button" onClick={openSignup}>Create an account</button>
              </p>
            </form>
          </div>
        </div>
      )}

      {showSignup && (
        <div className="modal-backdrop" onClick={() => setShowSignup(false)}>
          <div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="signup-title" onClick={e => e.stopPropagation()}>
            <button type="button" className="modal-close" aria-label="Close" onClick={() => setShowSignup(false)}>
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                <path d="M3 3l8 8M11 3L3 11" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
            </button>
            <form onSubmit={handleSignup} className="modal-stack">
              <div className="modal-head">
                <p className="modal-kicker">Account</p>
                <h2 id="signup-title">Create account</h2>
                <p className="modal-sub">A username, email, and password is all it takes.</p>
              </div>
              <label className="field-label">
                Username
                <input type="text" autoComplete="username" placeholder="yourname" value={username} onChange={e => setUsername(e.target.value)} required className="field" />
              </label>
              <label className="field-label">
                Email
                <input type="email" autoComplete="email" placeholder="you@email.com" value={email} onChange={e => setEmail(e.target.value)} required className="field" />
              </label>
              <label className="field-label">
                Password
                <input type="password" autoComplete="new-password" placeholder="Create a password" value={password} onChange={e => setPassword(e.target.value)} required className="field" />
              </label>
              <button type="submit" disabled={loading} className="btn-modal">
                {loading ? 'Creating...' : 'Sign up'}
              </button>
              {msg && <p className="form-note">{msg}</p>}
              <p className="modal-switch">
                Already have an account?
                <button type="button" onClick={openSignin}>Sign in</button>
              </p>
            </form>
          </div>
        </div>
      )}
    </main>
  )
}
