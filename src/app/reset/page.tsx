'use client'
import { useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useRouter } from 'next/navigation'

export default function Reset() {
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [msg, setMsg] = useState('')
  const [loading, setLoading] = useState(false)
  const router = useRouter()

  async function update(e: React.FormEvent) {
    e.preventDefault()
    if (password !== confirm) { setMsg('Passwords do not match'); return }
    setLoading(true)
    const { error } = await supabase.auth.updateUser({ password })
    if (error) setMsg(error.message)
    else {
      setMsg('Password updated')
      setTimeout(() => router.push('/'), 1000)
    }
    setLoading(false)
  }

  return (
    <main className="min-h-screen bg-black text-white flex items-center justify-center p-4">
      <form onSubmit={update} className="w-full max-w-sm space-y-3">
        <h1 className="text-xl font-bold">New password</h1>
        <input type="password" placeholder="New password" value={password} onChange={e => setPassword(e.target.value)} required minLength={6} className="w-full p-3 rounded-xl bg-zinc-900 border border-zinc-800" />
        <input type="password" placeholder="Confirm new password" value={confirm} onChange={e => setConfirm(e.target.value)} required minLength={6} className="w-full p-3 rounded-xl bg-zinc-900 border border-zinc-800" />
        {msg && <div className="text-sm text-zinc-400">{msg}</div>}
        <button type="submit" disabled={loading} className="w-full bg-purple-600 py-3 rounded-xl font-semibold">{loading ? '...' : 'Update password'}</button>
      </form>
    </main>
  )
}
