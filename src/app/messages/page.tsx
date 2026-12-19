'use client'
import { useEffect, useState, useRef, Suspense } from 'react'
import { supabase } from '@/lib/supabase'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { encryptForBoth, decrypt, ciphertextFor, getPrivateKey, generateKeys, savePrivateKey } from '@/lib/crypto'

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

function pinKey(userId: string, otherId: string) {
  return `camly-pins:${userId}:${otherId}`
}

function readPins(userId: string, otherId: string) {
  try {
    const raw = JSON.parse(localStorage.getItem(pinKey(userId, otherId)) || '[]')
    return Array.isArray(raw) ? raw.map(Number).filter(Boolean) : []
  } catch {
    return []
  }
}

function writePins(userId: string, otherId: string, ids: number[]) {
  localStorage.setItem(pinKey(userId, otherId), JSON.stringify(ids))
}

function pinPath(a: string, b: string) {
  return `pins/${[a, b].sort().join('_')}.json`
}

async function loadSharedPins(userId: string, otherId: string) {
  const local = readPins(userId, otherId)
  try {
    const { data } = supabase.storage.from('profiles').getPublicUrl(pinPath(userId, otherId))
    const res = await fetch(`${data.publicUrl}?t=${Date.now()}`)
    if (!res.ok) return local
    const json = await res.json()
    const ids = Array.isArray(json?.ids) ? json.ids.map(Number).filter(Boolean) : local
    writePins(userId, otherId, ids)
    return ids
  } catch {
    return local
  }
}

async function saveSharedPins(userId: string, otherId: string, ids: number[]) {
  writePins(userId, otherId, ids)
  const body = new Blob([JSON.stringify({ ids })], { type: 'application/json' })
  await supabase.storage.from('profiles').upload(pinPath(userId, otherId), body, { upsert: true, contentType: 'application/json' })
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
  const [pinnedIds, setPinnedIds] = useState<number[]>([])
  const [pinsOpen, setPinsOpen] = useState(false)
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
          last: m.media_url ? '📎 Media' : await readMessage(m.content, m.sender_id === userId),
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
      content: m.content ? await readMessage(m.content, m.sender_id === userId) : m.content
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
    setPinsOpen(false)
    setPinnedIds(userId ? readPins(userId, otherId) : [])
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
    if (userId) loadSharedPins(userId, otherId).then(ids => {
      if (activeRef.current === otherId) setPinnedIds(ids)
    })
  }


  async function readMessage(content: string, mine: boolean) {
    if (!content || content === CLEARED) return content
    const plain = await decrypt(ciphertextFor(content, mine), getPrivateKey() || '')
    return plain || 'Encrypted message'
  }

  async function showContent(m: Message) {
    if (!m.content) return ''
    return readMessage(m.content, m.sender_id === userId)
  }

  async function send(e: React.FormEvent) {
    e.preventDefault()
    if (!userId || !active || !text.trim()) return
    setSendError('')
    const [{ data }, { data: mine }] = await Promise.all([
      supabase.from('profiles').select('public_key').eq('user_id', active).maybeSingle(),
      supabase.from('profiles').select('public_key').eq('user_id', userId).maybeSingle()
    ])
    const publicKey = data?.public_key?.trim() || ''
    const ownKey = mine?.public_key?.trim() || ''
    if (!publicKey) {
      setSendError('They have not opened messages yet, so this chat cannot be encrypted.')
      return
    }
    if (!ownKey) {
      setSendError('Your encryption key is not ready yet. Refresh and try again.')
      return
    }
    try {
      const encrypted = await encryptForBoth(text.trim(), publicKey, ownKey)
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
    if (active && pinnedIds.includes(messageId)) {
      const next = pinnedIds.filter(id => id !== messageId)
      setPinnedIds(next)
      saveSharedPins(userId, active, next)
    }
    await supabase.from('messages').delete().eq('id', messageId)
    loadConvos()
  }

  async function togglePin(messageId: number) {
    if (!userId || !active) return
    setMenu(null)
    const next = pinnedIds.includes(messageId) ? pinnedIds.filter(id => id !== messageId) : [messageId, ...pinnedIds]
    setPinnedIds(next)
    await saveSharedPins(userId, active, next)
  }

  function jumpToMessage(messageId: number) {
    setPinsOpen(false)
    document.getElementById(`msg-${messageId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }

  function openMenu(e: React.MouseEvent, target: { kind: 'convo'; otherId: string } | { kind: 'message'; messageId: number }) {
    e.preventDefault()
    e.stopPropagation()
    const width = 196
    const height = target.kind === 'message' ? 88 : 44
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
  const pinnedMessages = pinnedIds.map(id => messages.find(m => Number(m.id) === id)).filter((m): m is Message => !!m)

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
              <div className="msg-call-actions">
                <button type="button" className={`msg-call-btn${pinsOpen ? ' is-on' : ''}`} onClick={() => setPinsOpen(open => !open)} aria-label="Pinned messages" title="Pinned messages">
                  <PinIcon />
                </button>
                <button type="button" className="msg-call-btn" onClick={() => router.push(`/call?with=${active}&type=voice`)} aria-label="Voice call" title="Voice call">
                  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M6.6 10.8a15.5 15.5 0 0 0 6.6 6.6l2.2-2.2a1.2 1.2 0 0 1 1.2-.3c1.3.4 2.7.7 4.1.7a1.2 1.2 0 0 1 1.2 1.2V20a1.2 1.2 0 0 1-1.2 1.2A17.8 17.8 0 0 1 2.8 3.4 1.2 1.2 0 0 1 4 2.2h3.2A1.2 1.2 0 0 1 8.4 3.4c0 1.4.2 2.8.7 4.1a1.2 1.2 0 0 1-.3 1.2L6.6 10.8Z" />
                  </svg>
                </button>
                <button type="button" className="msg-call-btn" onClick={() => router.push(`/call?with=${active}&type=video`)} aria-label="Video call" title="Video call">
                  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h7A2.5 2.5 0 0 1 16 6.5v11A2.5 2.5 0 0 1 13.5 20h-7A2.5 2.5 0 0 1 4 17.5v-11ZM17.2 9.1l3.3-2.1A1 1 0 0 1 22 7.9v8.2a1 1 0 0 1-1.5.9l-3.3-2.1V9.1Z" />
                  </svg>
                </button>
              </div>
            </header>
            {pinnedMessages[0] && (
              <button type="button" className="msg-pins-bar" onClick={() => jumpToMessage(Number(pinnedMessages[0].id))}>
                <PinIcon />
                <span>{pinnedMessages[0].content || 'Pinned media'}</span>
              </button>
            )}
            {pinsOpen && (
              <div className="msg-pins-panel">
                <strong>Pinned messages</strong>
                {pinnedMessages.length === 0 && <p className="msg-pins-empty">No pinned messages yet.</p>}
                {pinnedMessages.map(m => (
                  <button key={m.id} type="button" onClick={() => jumpToMessage(Number(m.id))}>
                    {m.content || 'Pinned media'}
                    <small>{new Date(m.created_at).toLocaleString()}</small>
                  </button>
                ))}
              </div>
            )}
            <div className="msg-log">
              {messages.map(m => {
                const mine = m.sender_id === userId
                return (
                  <div key={m.id} id={`msg-${m.id}`} className={`msg-line${mine ? ' mine' : ''}${pinnedIds.includes(Number(m.id)) ? ' is-pinned' : ''}`} onContextMenu={e => openMenu(e, { kind: 'message', messageId: Number(m.id) })}>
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
                        {pinnedIds.includes(Number(m.id)) && <span className="msg-pin-mark">Pinned · </span>}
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
            <>
              <button type="button" className="plain" role="menuitem" onClick={() => togglePin(menu.messageId)}>{pinnedIds.includes(menu.messageId) ? 'Unpin message' : 'Pin message'}</button>
              <button type="button" className="danger" role="menuitem" onClick={() => deleteMessage(menu.messageId)}>Delete message</button>
            </>
          ) : (
            <button type="button" className="danger" role="menuitem" onClick={() => deleteConvo(menu.otherId)}>Delete conversation</button>
          )}
        </div>
      )}
    </main>
  )
}

function PinIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M14.9 3.4c.6-.6 1.6-.6 2.2 0l3.5 3.5c.6.6.6 1.6 0 2.2l-1.1 1.1 1.3 1.3c.3.3.3.9 0 1.2l-1.5 1.5c-.3.3-.9.3-1.2 0l-.5-.5-2.4 2.4.6 2.1c.1.5 0 1-.4 1.3l-.7.7-3.2-3.2-5.6 5.6-.8-.8 5.6-5.6-3.2-3.2.7-.7c.3-.4.8-.5 1.3-.4l2.1.6 2.4-2.4-.5-.5c-.3-.3-.3-.9 0-1.2l1.5-1.5c.3-.3.9-.3 1.2 0l1.3 1.3 1.1-1.1Z" />
    </svg>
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
