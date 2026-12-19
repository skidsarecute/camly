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

type Person = { user_id: string; username: string; display_name: string; avatar_url: string }

function hiddenKey(userId: string) {
  return `camly-hidden-dms:${userId}`
}

function readHidden(userId: string) {
  try {
    return JSON.parse(localStorage.getItem(hiddenKey(userId)) || '{}') as Record<string, number>
  } catch {
    return {}
  }
}

function hidePartner(userId: string, otherId: string) {
  const map = readHidden(userId)
  map[otherId] = Date.now()
  localStorage.setItem(hiddenKey(userId), JSON.stringify(map))
}

const CLEARED = 'camly:cleared'

function unhidePartner(userId: string, otherId: string) {
  const map = readHidden(userId)
  delete map[otherId]
  localStorage.setItem(hiddenKey(userId), JSON.stringify(map))
}

function hiddenMsgKey(userId: string) {
  return `camly-hidden-msgs:${userId}`
}

function readHiddenMsgs(userId: string) {
  try {
    const raw = JSON.parse(localStorage.getItem(hiddenMsgKey(userId)) || '[]')
    return new Set<number>(Array.isArray(raw) ? raw.map(Number) : [])
  } catch {
    return new Set<number>()
  }
}

function hideMessage(userId: string, messageId: number) {
  const ids = readHiddenMsgs(userId)
  ids.add(messageId)
  localStorage.setItem(hiddenMsgKey(userId), JSON.stringify(Array.from(ids)))
}

function MessagesContent() {
  const [userId, setUserId] = useState<string | null>(null)
  const [convos, setConvos] = useState<Convo[]>([])
  const [active, setActive] = useState<string | null>(null)
  const [activeProfile, setActiveProfile] = useState<Convo | null>(null)
  const [messages, setMessages] = useState<Message[]>([])
  const [text, setText] = useState('')
  const [sendError, setSendError] = useState('')
  const [search, setSearch] = useState('')
  const [people, setPeople] = useState<Person[]>([])
  const [menu, setMenu] = useState<{ x: number; y: number; kind: 'convo'; otherId: string } | { x: number; y: number; kind: 'message'; messageId: number } | null>(null)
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
    const hidden = readHidden(userId)
    const hiddenMsgs = readHiddenMsgs(userId)
    const map = new Map<string, Convo>()
    const dropped = new Set<string>()
    for (const m of data) {
      if (hiddenMsgs.has(Number(m.id))) continue
      const other = m.sender_id === userId ? m.receiver_id : m.sender_id
      if (dropped.has(other)) continue
      const hiddenAt = hidden[other] || 0
      if (!map.has(other)) {
        if (m.content === CLEARED || new Date(m.created_at).getTime() <= hiddenAt) {
          dropped.add(other)
          continue
        }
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
      const hiddenMsgs = readHiddenMsgs(userId)
      const decrypted = await Promise.all((data || []).filter((m: any) => m.content !== CLEARED && !hiddenMsgs.has(Number(m.id))).map(async (m: any) => ({
      ...m,
      content: m.content ? (await decrypt(m.content, getPrivateKey() || '') || m.content) : m.content
    })))
    setMessages(decrypted)
      setTimeout(() => bottom.current?.scrollIntoView({ behavior: 'smooth' }), 50)
    }
    await supabase.from('messages').update({ read: true }).eq('receiver_id', userId).eq('sender_id', otherId)
  }

  async function openChat(otherId: string) {
    if (userId) unhidePartner(userId, otherId)
    setSendError('')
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
    setSendError('')
    const { data } = await supabase.from('profiles').select('public_key').eq('user_id', active).maybeSingle()
    const publicKey = data?.public_key?.trim() || ''
    if (!publicKey) {
      setSendError('They have not opened messages yet, so this chat cannot be encrypted.')
      return
    }
    try {
      const encrypted = await encrypt(text.trim(), publicKey)
      const { error } = await supabase.from('messages').insert({ sender_id: userId, receiver_id: active, content: encrypted })
      if (error) {
        setSendError('Message could not be sent.')
        return
      }
      setText('')
      loadMessages(active)
      loadConvos()
    } catch {
      setSendError('Their encryption key is invalid, so this message was not sent.')
    }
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

  async function deleteConvo(otherId: string) {
    if (!userId) return
    setMenu(null)
    hidePartner(userId, otherId)
    setConvos(prev => prev.filter(c => c.otherId !== otherId))
    const { data: rows } = await supabase.from('messages').select('id')
      .or(`and(sender_id.eq.${userId},receiver_id.eq.${otherId}),and(sender_id.eq.${otherId},receiver_id.eq.${userId})`)
    if (rows?.length) {
      await supabase.from('messages').delete().in('id', rows.map(row => row.id))
    }
    await supabase.from('messages').insert({ sender_id: userId, receiver_id: otherId, content: CLEARED })
    if (activeRef.current === otherId) {
      setActive(null)
      activeRef.current = null
      setActiveProfile(null)
      setMessages([])
    }
    loadConvos()
  }

  async function deleteMessage(messageId: number) {
    if (!userId) return
    setMenu(null)
    hideMessage(userId, messageId)
    setMessages(prev => prev.filter(m => m.id !== messageId))
    await supabase.from('messages').delete().eq('id', messageId)
    loadConvos()
  }

  function openMenu(e: React.MouseEvent, target: { kind: 'convo'; otherId: string } | { kind: 'message'; messageId: number }) {
    e.preventDefault()
    e.stopPropagation()
    const width = 196
    const height = 44
    setMenu({
      x: Math.min(e.clientX, window.innerWidth - width - 8),
      y: Math.min(e.clientY, window.innerHeight - height - 8),
      ...target
    })
  }

  useEffect(() => {
    if (!menu) return
    function close() { setMenu(null) }
    window.addEventListener('mousedown', close)
    window.addEventListener('scroll', close, true)
    return () => {
      window.removeEventListener('mousedown', close)
      window.removeEventListener('scroll', close, true)
    }
  }, [menu])

  useEffect(() => {
    const q = search.trim()
    if (!userId || q.length < 2) { setPeople([]); return }
    const handle = setTimeout(async () => {
      const { data } = await supabase.from('profiles').select('user_id, username, display_name, avatar_url').ilike('username', `%${q}%`).limit(8)
      const known = new Set(convos.map(c => c.otherId))
      setPeople((data || []).filter(p => p.user_id !== userId && !known.has(p.user_id)))
    }, 220)
    return () => clearTimeout(handle)
  }, [search, userId, convos])

  const query = search.trim().toLowerCase()
  const visibleConvos = query
    ? convos.filter(c => c.displayName.toLowerCase().includes(query) || c.username.toLowerCase().includes(query))
    : convos
  const totalUnread = convos.reduce((a, c) => a + c.unread, 0)

  return (
    <main className="msg-app text-white">
      <aside className={`msg-list${active ? ' is-hidden' : ''}`}>
        <div className="msg-list-head">
          <Link href="/" className="brand-lockup settings-brand">
            <span className="logo-mark">C</span>
            <span className="brand">Camly</span>
          </Link>
          <p className="settings-label">Messages{totalUnread > 0 ? ` · ${totalUnread}` : ''}</p>
          <form className="msg-search" onSubmit={e => e.preventDefault()}>
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Find a username" className="field" />
          </form>
          {people.length > 0 && (
            <div className="msg-results">
              {people.map(r => (
                <button key={r.user_id} type="button" onClick={() => { openChat(r.user_id); setPeople([]); setSearch('') }}>
                  <Avatar src={r.avatar_url} name={r.display_name || r.username} />
                  <span>{r.display_name || r.username}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="msg-convos">
          {visibleConvos.map(c => (
            <div
              key={c.otherId}
              className={`msg-row${active === c.otherId ? ' active' : ''}`}
              onContextMenu={e => openMenu(e, { kind: 'convo', otherId: c.otherId })}
            >
              <button type="button" className="msg-row-open" onClick={() => openChat(c.otherId)}>
                <Avatar src={c.avatar} name={c.displayName} />
                <span className="msg-row-copy">
                  <span className="msg-row-top">
                    <strong>{c.displayName}</strong>
                    {c.unread > 0 && <em>{c.unread}</em>}
                  </span>
                  <small>{c.last || 'No messages yet'}</small>
                </span>
              </button>
            </div>
          ))}
          {convos.length === 0 && <p className="msg-empty-list">No conversations yet</p>}
          {convos.length > 0 && visibleConvos.length === 0 && <p className="msg-empty-list">No one in your messages matches that.</p>}
        </div>
      </aside>

      <section className={`msg-thread${active ? ' is-open' : ''}`}>
        {active && activeProfile ? (
          <>
            <header className="msg-head" onContextMenu={e => openMenu(e, { kind: 'convo', otherId: active })}>
              <button type="button" className="msg-back" onClick={() => { setActive(null); setMessages([]) }} aria-label="Back to conversations">
                <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                  <path d="M9 2.5L4.5 7 9 11.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
              <Link href={`/u/${activeProfile.username}`} className="msg-person">
                <Avatar src={activeProfile.avatar} name={activeProfile.displayName} />
                <span>
                  <strong>{activeProfile.displayName}</strong>
                  <small>@{activeProfile.username}</small>
                </span>
              </Link>
              <div style={{marginLeft:'auto',display:'flex',gap:8}}>
                <button onClick={() => router.push(`/call?with=${active}&type=voice`)} style={{width:36,height:36,borderRadius:'50%',background:'#27272a',border:'none',color:'white',cursor:'pointer'}} title="Voice call">📞</button>
                <button onClick={() => router.push(`/call?with=${active}&type=video`)} style={{width:36,height:36,borderRadius:'50%',background:'#27272a',border:'none',color:'white',cursor:'pointer'}} title="Video call">🎥</button>
              </div>
            </header>
            <div className="msg-log">
              {messages.map(m => {
                const mine = m.sender_id === userId
                return (
                  <div key={m.id} className={`msg-line${mine ? ' mine' : ''}`} onContextMenu={e => openMenu(e, { kind: 'message', messageId: m.id })}>
                    {!mine && (
                      <Link href={`/u/${activeProfile.username}`} className="msg-line-avatar" aria-label={activeProfile.displayName}>
                        <Avatar src={activeProfile.avatar} name={activeProfile.displayName} />
                      </Link>
                    )}
                    <div className="msg-stack">
                      {m.media_url && (
                        m.media_url.match(/\.(mp4|webm|mov)$/i)
                          ? <video src={m.media_url} controls className="msg-media" />
                          : <img src={m.media_url} alt="" className="msg-media" />
                      )}
                      {m.content && <div className={`msg-bubble${mine ? ' mine' : ''}`}>{m.content}</div>}
                      <time>
                        {new Date(m.created_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                        {mine ? (m.read ? ' · Read' : ' · Sent') : ''}
                      </time>
                    </div>
                  </div>
                )
              })}
              <div ref={bottom} />
            </div>
            {sendError && <p className="msg-send-error">{sendError}</p>}
            <form onSubmit={send} className="msg-compose">
              <button type="button" className="msg-attach" onClick={() => fileRef.current?.click()} aria-label="Attach a file">
                {uploading ? '…' : '+'}
              </button>
              <input ref={fileRef} type="file" accept="image/*,video/*" onChange={sendMedia} hidden />
              <input value={text} onChange={e => setText(e.target.value)} placeholder={`Message ${activeProfile.displayName}`} className="field" />
              <button className="btn-modal msg-send" disabled={!text.trim() || uploading}>Send</button>
            </form>
          </>
        ) : (
          <div className="msg-blank">
            <p className="modal-kicker">Messages</p>
            <h1>Pick a conversation</h1>
            <p>Or search for someone and start a new one.</p>
          </div>
        )}
      </section>
      {menu && (
        <div className="msg-context" style={{ top: menu.y, left: menu.x }} role="menu" onMouseDown={e => e.stopPropagation()}>
          {menu.kind === 'message' ? (
            <button type="button" className="danger" role="menuitem" onClick={() => deleteMessage(menu.messageId)}>Delete message</button>
          ) : (
            <button type="button" className="danger" role="menuitem" onClick={() => deleteConvo(menu.otherId)}>Delete conversation</button>
          )}
        </div>
      )}
    </main>
  )
}

function Avatar({ src, name }: { src?: string; name: string }) {
  const letter = (name || 'C').slice(0, 1).toUpperCase()
  return (
    <span className="msg-avatar">
      {src ? <img src={src} alt="" /> : letter}
    </span>
  )
}

export default function Messages() {
  return (
    <Suspense fallback={<main className="msg-app text-white" />}>
      <MessagesContent />
    </Suspense>
  )
}
