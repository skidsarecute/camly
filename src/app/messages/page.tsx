'use client'
import { useEffect, useState, useRef, Suspense } from 'react'
import { supabase } from '@/lib/supabase'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { encrypt, decrypt, getPrivateKey, generateKeys, savePrivateKey } from '@/lib/crypto'

type Message = {
  id: number
  sender_id: string
  receiver_id: string
  content: string
  created_at: string
  read: boolean
  media_url?: string
}

type Convo = {
  otherId: string
  username: string
  displayName: string
  avatar: string
  last: string
  unread: number
}

function MessagesContent() {
  const [userId, setUserId] = useState<string | null>(null)
  const [convos, setConvos] = useState<Convo[]>([])
  const [active, setActive] = useState<string | null>(null)
  const [activeProfile, setActiveProfile] = useState<Convo | null>(null)
  const [messages, setMessages] = useState<Message[]>([])
  const [text, setText] = useState('')
  const [search, setSearch] = useState('')
  const [results, setResults] = useState<any[]>([])
  const [uploading, setUploading] = useState(false)
  const bottom = useRef<HTMLDivElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const activeRef = useRef<string | null>(null)
  const router = useRouter()
  const searchParams = useSearchParams()

  useEffect(() => { activeRef.current = active }, [active])

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      if (!data.user) { router.push('/'); return }
      setUserId(data.user.id)
    })
  }, [router])

  useEffect(() => {
    if (!userId) return
    loadConvos()
    const channel = supabase
      .channel('inbox')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, () => {
        loadConvos()
        const current = activeRef.current
        if (current) loadMessages(current)
      })
      .subscribe()
    const interval = setInterval(() => loadConvos(), 8000)
    return () => { supabase.removeChannel(channel); clearInterval(interval) }
  }, [userId])


  useEffect(() => {
    const to = searchParams.get('to')
    if (!to || !userId) return
    supabase.from('profiles').select('user_id').eq('username', to).maybeSingle().then(({ data }) => {
      if (data) openChat(data.user_id)
    })
  }, [userId, searchParams])


  useEffect(() => {
    if (!userId) return
    // Ensure we have keys
    if (!getPrivateKey()) {
      generateKeys().then(async ({ publicKey, privateKey }) => {
        savePrivateKey(privateKey)
        await supabase.from('profiles').update({ public_key: publicKey }).eq('user_id', userId)
      })
    }
  }, [userId])

  async function loadConvos() {
    if (!userId) return
    const { data } = await supabase.from('messages').select('*').or(`sender_id.eq.${userId},receiver_id.eq.${userId}`).order('created_at', { ascending: false })
    if (!data) return
    const map = new Map<string, Convo>()
    for (const m of data) {
      const other = m.sender_id === userId ? m.receiver_id : m.sender_id
      if (!map.has(other)) {
        const { data: prof } = await supabase.from('profiles').select('username, display_name, avatar_url').eq('user_id', other).maybeSingle()
        map.set(other, {
          otherId: other,
          username: prof?.username || 'user',
          displayName: prof?.display_name || prof?.username || 'user',
          avatar: prof?.avatar_url || '',
          last: m.media_url ? '📎 Media' : m.content,
          unread: 0
        })
      }
      if (m.receiver_id === userId && !m.read) map.get(other)!.unread++
    }
    setConvos(Array.from(map.values()))
  }

  async function loadMessages(otherId: string) {
    if (!userId) return
    const { data } = await supabase.from('messages').select('*')
      .or(`and(sender_id.eq.${userId},receiver_id.eq.${otherId}),and(sender_id.eq.${otherId},receiver_id.eq.${userId})`)
      .order('created_at', { ascending: true })
    // Only set if still on this chat
    if (activeRef.current === otherId) {
      const decrypted = await Promise.all((data || []).map(async (m: any) => ({
      ...m,
      content: m.content ? (await decrypt(m.content, getPrivateKey() || '') || m.content) : m.content
    })))
    setMessages(decrypted)
      setTimeout(() => bottom.current?.scrollIntoView({ behavior: 'smooth' }), 50)
    }
    await supabase.from('messages').update({ read: true }).eq('receiver_id', userId).eq('sender_id', otherId)
  }

  async function openChat(otherId: string) {
    setMessages([])
    setActive(otherId)
    activeRef.current = otherId
    const { data: prof } = await supabase.from('profiles').select('username, display_name, avatar_url').eq('user_id', otherId).maybeSingle()
    setActiveProfile({
      otherId,
      username: prof?.username || 'user',
      displayName: prof?.display_name || prof?.username || 'user',
      avatar: prof?.avatar_url || '',
      last: '',
      unread: 0
    })
    loadMessages(otherId)
  }


  async function showContent(m: Message) {
    if (!m.content) return ''
    const priv = getPrivateKey()
    if (!priv) return m.content
    // Try decrypt (might be ours or theirs)
    const decrypted = await decrypt(m.content, priv)
    return decrypted === '[encrypted]' ? m.content : decrypted
  }

  async function send(e: React.FormEvent) {
    e.preventDefault()
    if (!userId || !active || !text.trim()) return
    const encrypted = await encrypt(text.trim(), (await supabase.from('profiles').select('public_key').eq('user_id', active).maybeSingle()).data?.public_key || '')
    await supabase.from('messages').insert({ sender_id: userId, receiver_id: active, content: encrypted })
    setText('')
    loadMessages(active)
  }

  async function sendMedia(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file || !userId || !active) return
    setUploading(true)
    const ext = file.name.split('.').pop()
    const path = `messages/${userId}/${Date.now()}.${ext}`
    const { error } = await supabase.storage.from('profiles').upload(path, file)
    if (!error) {
      const { data } = supabase.storage.from('profiles').getPublicUrl(path)
      await supabase.from('messages').insert({ sender_id: userId, receiver_id: active, content: '', media_url: data.publicUrl })
      loadMessages(active)
    }
    setUploading(false)
    if (fileRef.current) fileRef.current.value = ''
  }

  async function findUser() {
    if (!search.trim()) return
    const { data } = await supabase.from('profiles').select('user_id, username, display_name, avatar_url').ilike('username', `%${search.trim()}%`)
    setResults(data || [])
  }

  const totalUnread = convos.reduce((a, c) => a + c.unread, 0)

  return (
    <main className="min-h-screen bg-black text-white flex">
      <aside className={`w-full md:w-80 border-r border-zinc-800 flex flex-col ${active ? 'hidden md:flex' : 'flex'}`}>
        <div className="p-4 border-b border-zinc-800">
          <h1 className="font-bold">Messages {totalUnread > 0 && <span className="text-purple-400">({totalUnread})</span>}</h1>
          <div className="mt-2 flex gap-2">
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search..." className="flex-1 p-2 rounded-lg bg-zinc-900 border border-zinc-800 text-sm" />
            <button onClick={findUser} className="bg-zinc-800 px-3 rounded-lg text-sm">Find</button>
          </div>
          {results.map(r => (
            <button key={r.user_id} onClick={() => { openChat(r.user_id); setResults([]); setSearch('') }} className="flex items-center gap-2 text-sm text-purple-300 mt-2">
              {r.avatar_url && <img src={r.avatar_url} className="w-6 h-6 rounded-full" />}
              {r.display_name || r.username}
            </button>
          ))}
        </div>
        <div className="flex-1 overflow-y-auto">
          {convos.map(c => (
            <button key={c.otherId} onClick={() => openChat(c.otherId)} className={`w-full text-left p-3 border-b border-zinc-800 hover:bg-zinc-900 flex items-center gap-3 ${active === c.otherId ? 'bg-zinc-900' : ''}`}>
              <div className="w-10 h-10 rounded-full bg-zinc-800 overflow-hidden shrink-0">
                {c.avatar && <img src={c.avatar} className="w-full h-full object-cover" />}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex justify-between">
                  <span className="font-medium truncate">{c.displayName}</span>
                  {c.unread > 0 && <span className="bg-purple-500 text-black text-xs px-2 rounded-full">{c.unread}</span>}
                </div>
                <div className="text-xs text-zinc-500 truncate">{c.last}</div>
              </div>
            </button>
          ))}
          {convos.length === 0 && <p className="p-4 text-zinc-500 text-sm">No conversations yet</p>}
        </div>
      </aside>

      <section className={`flex-1 flex flex-col ${active ? 'flex' : 'hidden md:flex'}`}>
        {active && activeProfile ? (
          <>
            <div className="p-3 border-b border-zinc-800 flex items-center gap-3">
              <button onClick={() => { setActive(null); setMessages([]) }} className="md:hidden text-zinc-400">←</button>
              <Link href={`/u/${activeProfile.username}`} className="flex items-center gap-3 hover:opacity-80">
                <div className="w-10 h-10 rounded-full bg-zinc-800 overflow-hidden">
                  {activeProfile.avatar && <img src={activeProfile.avatar} className="w-full h-full object-cover" />}
                </div>
                <div>
                  <div className="font-semibold">{activeProfile.displayName}</div>
                  <div className="text-xs text-zinc-500">@{activeProfile.username}</div>
                </div>
              </Link>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {messages.map(m => (
                <div key={m.id} className={`flex gap-2 ${m.sender_id === userId ? 'flex-row-reverse' : ''}`}>
                  {m.sender_id !== userId && (
                    <Link href={`/u/${activeProfile.username}`} className="w-8 h-8 rounded-full bg-zinc-800 overflow-hidden shrink-0">
                      {activeProfile.avatar && <img src={activeProfile.avatar} className="w-full h-full object-cover" />}
                    </Link>
                  )}
                  <div className={`max-w-[70%] ${m.sender_id === userId ? 'items-end' : ''}`}>
                    {m.media_url && (
                      m.media_url.match(/\.(mp4|webm|mov)$/i)
                        ? <video src={m.media_url} controls className="rounded-xl max-w-full" />
                        : <img src={m.media_url} className="rounded-xl max-w-full" />
                    )}
                    {m.content && (
                      <div className={`p-3 rounded-xl text-sm ${m.sender_id === userId ? 'bg-purple-500 text-black' : 'bg-zinc-800'}`}>
                        {m.content}
                      </div>
                    )}
                    <div className="text-[10px] text-zinc-600 mt-1">
                      {m.sender_id === userId && (m.read ? 'Read' : 'Sent')}
                    </div>
                  </div>
                </div>
              ))}
              <div ref={bottom} />
            </div>
            <form onSubmit={send} className="p-3 border-t border-zinc-800 flex gap-2 items-center">
              <button type="button" onClick={() => fileRef.current?.click()} className="text-zinc-400 text-xl px-2">
                {uploading ? '...' : '+'}
              </button>
              <input ref={fileRef} type="file" accept="image/*,video/*" onChange={sendMedia} className="hidden" />
              <input value={text} onChange={e => setText(e.target.value)} placeholder="Message..." className="flex-1 p-3 rounded-xl bg-zinc-900 border border-zinc-800 text-sm" />
              <button className="bg-purple-500 text-black px-4 py-2 rounded-xl font-semibold text-sm">Send</button>
            </form>
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-center p-6">
            <p className="text-lg text-zinc-300">Message your e-girl</p>
            <p className="text-sm text-zinc-500 mt-2">or start a new conversation</p>
          </div>
        )}
      </section>
    </main>
  )
}

export default function Messages() {
  return (
    <Suspense fallback={<main className="min-h-screen bg-black text-white flex items-center justify-center">Loading...</main>}>
      <MessagesContent />
    </Suspense>
  )
}
