'use client'
import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import Link from 'next/link'

type Profile = {
  id: number
  display_name: string
  bio: string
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
    <main className="min-h-screen bg-black text-white p-6">
      <nav className="flex items-center justify-between mb-8">
        <Link href="/" className="text-xl font-bold text-purple-400">Camly</Link>
        <Link href="/" className="text-sm text-zinc-400">Home</Link>
      </nav>
      <h1 className="text-3xl font-bold mb-6">Browse</h1>
      {loading ? (
        <p className="text-zinc-500">Loading...</p>
      ) : sellers.length === 0 ? (
        <p className="text-zinc-500">No sellers yet. Be the first to apply.</p>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
          {sellers.map(s => (
            <div key={s.id} className="bg-zinc-900 rounded-2xl p-4 border border-zinc-800">
              <div className="font-semibold">{s.display_name}</div>
              <div className="text-sm text-zinc-400 mt-1">{s.bio}</div>
            </div>
          ))}
        </div>
      )}
    </main>
  )
}
