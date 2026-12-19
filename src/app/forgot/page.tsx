'use client'
import { useState } from 'react'
import { supabase } from '@/lib/supabase'
import Link from 'next/link'

export default function Forgot() {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [msg, setMsg] = useState('')
  const [loading, setLoading] = useState(false)

  async function send(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setMsg('')
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: 'https://camly.sh/reset'
    })
    if (error) setMsg(error.message)
    else setSent(true)
    setLoading(false)
  }

  return (
    <main className="min-h-screen bg-black text-white flex items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <h1 className="text-xl font-bold mb-4">Reset password</h1>
        {sent ? (
          <p className="text-zinc-400">Check your email for a reset link.</p>
        ) : (
          <form onSubmit={send} className="space-y-3">
            <input type="email" placeholder="Your email" value={email} onChange={e => setEmail(e.target.value)} required className="w-full p-3 rounded-xl bg-zinc-900 border border-zinc-800" />
            {msg && <div className="text-sm text-red-400">{msg}</div>}
            <button type="submit" disabled={loading} className="w-full bg-purple-600 py-3 rounded-xl font-semibold">{loading ? '...' : 'Send reset link'}</button>
          </form>
        )}
        <Link href="/" className="block mt-4 text-sm text-zinc-500">Back to home</Link>
      </div>
    </main>
  )
}
