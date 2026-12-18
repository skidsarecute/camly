'use client'
import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import Link from 'next/link'

type Profile = {
  id: number
  username: string
  display_name: string
  bio: string
  avatar_url?: string
  banner_url?: string
  is_seller: boolean
  approved: boolean
}

export default function Browse() {
  const [sellers, setSellers] = useState<Profile[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    supabase
      .from('profiles')
      .select('*')
      .eq('is_seller', true)
      .eq('approved', true)
      .eq('banned', false)
      .or('role.is.null,role.eq.user')
      .then(({ data }) => {
        setSellers(data || [])
        setLoading(false)
      })
  }, [])

  return (
    <main className="pub-app text-white">
      <header className="pub-bar">
        <Link href="/" className="brand-lockup">
          <span className="logo-mark">C</span>
          <span className="brand">Camly</span>
        </Link>
        <span className="profile-crumb">Browse</span>
      </header>
      <div className="browse-wrap">
        <div className="browse-intro rise">
          <p className="modal-kicker">Sellers</p>
          <h1>Browse</h1>
        </div>
        {loading ? (
          <p className="pub-status">Loading…</p>
        ) : sellers.length === 0 ? (
          <p className="pub-status">No sellers yet.</p>
        ) : (
          <div className="browse-grid">
            {sellers.map(s => {
              const name = s.display_name || s.username || 'Seller'
              const card = (
                <article className="browse-card">
                  <div className="browse-banner">
                    {s.banner_url && <img src={s.banner_url} alt="" />}
                  </div>
                  <div className="browse-avatar">
                    {s.avatar_url ? <img src={s.avatar_url} alt="" /> : name.slice(0, 1).toUpperCase()}
                  </div>
                  <strong>{name}</strong>
                  {s.username && <small>@{s.username}</small>}
                  {s.bio && <p>{s.bio}</p>}
                </article>
              )
              return s.username ? (
                <Link key={s.id} href={`/u/${s.username}`} className="browse-link">{card}</Link>
              ) : (
                <div key={s.id}>{card}</div>
              )
            })}
          </div>
        )}
      </div>
    </main>
  )
}
