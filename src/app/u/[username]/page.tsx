'use client'
import { useEffect, useState, Suspense } from 'react'
import { supabase } from '@/lib/supabase'
import { useParams } from 'next/navigation'
import Link from 'next/link'

function ProfileContent() {
  const params = useParams()
  const username = params?.username as string
  const [profile, setProfile] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')

  useEffect(() => {
    if (!username) return
    supabase.from('profiles').select('*').ilike('username', username).maybeSingle().then(({ data, error }) => {
      setProfile(data)
      setErr(error?.message || '')
      setLoading(false)
    })
  }, [username])

  const name = profile?.display_name || profile?.username || 'Profile'
  const initial = name.slice(0, 1).toUpperCase()
  const joined = profile?.created_at
    ? new Date(profile.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
    : null

  return (
    <main className="pub-app text-white">
      <header className="pub-bar">
        <Link href="/" className="brand-lockup">
          <span className="logo-mark">C</span>
          <span className="brand">Camly</span>
        </Link>
      </header>
      <div className="pub-wrap">
        {loading ? (
          <p className="pub-status">Loading profile…</p>
        ) : !profile ? (
          <div className="pub-status">
            <h1>User not found</h1>
            <p>No profile for @{username}.</p>
            {err && <p>{err}</p>}
          </div>
        ) : (
          <article className="settings-preview pub-card rise">
            <div className="settings-preview-banner">
              {profile.banner_url && <img src={profile.banner_url} alt="" />}
            </div>
            <div className="settings-preview-body pub-body">
              <div className="settings-preview-avatar">
                {profile.avatar_url ? <img src={profile.avatar_url} alt="" /> : <span>{initial}</span>}
              </div>
              <h1>{name}</h1>
              <p className="settings-handle">@{profile.username}</p>
              {profile.bio && <p className="settings-about">{profile.bio}</p>}
              {joined && <p className="pub-joined">Camly user since {joined}</p>}
              <Link href={`/messages?to=${profile.username}`} className="btn-modal pub-message">Message</Link>
            </div>
          </article>
        )}
      </div>
    </main>
  )
}

export default function PublicProfile() {
  return (
    <Suspense fallback={<main className="pub-app text-white" />}>
      <ProfileContent />
    </Suspense>
  )
}
