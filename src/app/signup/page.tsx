'use client'
import { useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useRouter } from 'next/navigation'

export default function Signup() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [loading, setLoading] = useState(false)
  const [msg, setMsg] = useState('')
  const router = useRouter()

  async function handleSignup(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setMsg('')
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { name } }
    })
    if (error) {
      setMsg(error.message)
    } else {
      setMsg('Account created! Check your email to confirm, then set up your profile.')
      setTimeout(() => router.push('/profile-setup'), 2000)
    }
    setLoading(false)
  }

  return (
    <main className="min-h-screen bg-black text-white flex items-center justify-center">
      <form onSubmit={handleSignup} className="w-full max-w-sm space-y-4 p-6">
        <h1 className="text-2xl font-bold text-center">Create account</h1>
        <input
          type="text" placeholder="Name" value={name} onChange={e => setName(e.target.value)}
          className="w-full p-3 rounded-xl bg-zinc-900 border border-zinc-800" required
        />
        <input
          type="email" placeholder="Email" value={email} onChange={e => setEmail(e.target.value)}
          className="w-full p-3 rounded-xl bg-zinc-900 border border-zinc-800" required
        />
        <input
          type="password" placeholder="Password" value={password} onChange={e => setPassword(e.target.value)}
          className="w-full p-3 rounded-xl bg-zinc-900 border border-zinc-800" required
        />
        <button disabled={loading} className="w-full bg-purple-500 text-black py-3 rounded-xl font-semibold">
          {loading ? 'Creating...' : 'Sign up'}
        </button>
        {msg && <p className="text-sm text-center text-purple-300">{msg}</p>}
      </form>
    </main>
  )
}
