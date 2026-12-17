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

  if (loading) return <main className="min-h-screen bg-black text-white flex items-center justify-center">Loading...</main>
  if (!profile) return <main className="min-h-screen bg-black text-white flex flex-col items-center justify-center gap-2"><p>User not found</p><p className="text-xs text-zinc-500">searched: {username}</p>{err && <p className="text-xs text-red-400">{err}</p>}</main>

  const joined = profile.created_at ? new Date(profile.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : null

  return (
    <main className="min-h-screen bg-black text-white flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-gradient-to-b from-purple-950/40 to-black border border-zinc-800 rounded-3xl p-6 text-center">
        {/* Banner inside card */}
        <div className="relative h-32 -mx-6 -mt-6 mb-4 rounded-t-3xl overflow-hidden bg-gradient-to-r from-purple-900/50 to-zinc-900">
          {profile.banner_url && <img src={profile.banner_url} className="w-full h-full object-cover" />}
        </div>

        <div className="relative -mt-16 mx-auto w-32 h-32 rounded-full bg-zinc-800 border-4 border-black overflow-hidden">
          {profile.avatar_url && <img src={profile.avatar_url} className="w-full h-full object-cover" />}
        </div>

        <h1 className="text-2xl font-bold mt-4">{profile.display_name || profile.username}</h1>
        <p className="text-zinc-500 text-sm">@{profile.username}</p>
        {profile.bio && <p className="mt-3 text-zinc-300 text-sm">{profile.bio}</p>}
        {joined && <p className="mt-3 text-xs text-zinc-600">Camly user since {joined}</p>}

        <Link href={`/messages?to=${profile.username}`} className="inline-block mt-6 bg-purple-500 text-black px-8 py-2.5 rounded-full font-semibold">
          Message
        </Link>
      </div>
    </main>
  )
}

export default function PublicProfile() {
  return (
    <Suspense fallback={<main className="min-h-screen bg-black text-white flex items-center justify-center">Loading...</main>}>
      <ProfileContent />
    </Suspense>
  )
}
