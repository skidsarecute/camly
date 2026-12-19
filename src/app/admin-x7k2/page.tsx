'use client'
import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useRouter } from 'next/navigation'

const OWNER_EMAIL = '5613157@proton.me'

type Profile = {
  id: number
  user_id: string
  username: string
  display_name: string
  bio: string
  is_seller: boolean
  approved: boolean
  role?: string
  banned?: boolean
  ip?: string
}

type Application = {
  services: string[]
  faceUrl: string
  idUrl: string
  submittedAt?: string
}

export default function Admin() {
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [logs, setLogs] = useState<any[]>([])
  const [myEmail, setMyEmail] = useState('')
  const [allowed, setAllowed] = useState(false)
  const [isOwner, setIsOwner] = useState(false)
  const [myRole, setMyRole] = useState<string>('user')
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState<'pending' | 'users' | 'staff' | 'reviewers'>('pending')
  const [search, setSearch] = useState('')
  const [openId, setOpenId] = useState<number | null>(null)
  const [application, setApplication] = useState<Application | null>(null)
  const [applicationNote, setApplicationNote] = useState('')
  const router = useRouter()

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      const email = data.user?.email
      setMyEmail(email || '')
      if (!email) { router.push('/'); return }
      const isOwnerEmail = email === OWNER_EMAIL
      setIsOwner(isOwnerEmail)

      const { data: rows } = await supabase.from('profiles').select('*').order('created_at', { ascending: false })
      const all = rows || []
      setProfiles(all)

      const me = all.find(p => p.user_id === data.user?.id)
      const role = me?.role || 'user'
      setMyRole(role)
      const staff = role === 'admin' || role === 'mod' || role === 'reviewer'
      if (!isOwnerEmail && !staff) { router.push('/'); return }

      setAllowed(true)
      setLoading(false)
    })
  }, [router])

  async function setRole(id: number, role: string) {
    await supabase.from('profiles').update({ role }).eq('id', id)
    log('set role to ' + role, String(id))
    setProfiles(prev => prev.map(p => p.id === id ? { ...p, role } : p))
  }

  async function openApplication(profile: Profile) {
    if (openId === profile.id) {
      setOpenId(null)
      setApplication(null)
      setApplicationNote('')
      return
    }
    setOpenId(profile.id)
    setApplication(null)
    setApplicationNote('Loading application…')
    const { data } = supabase.storage.from('profiles').getPublicUrl(`applications/${profile.user_id}/application.json`)
    try {
      const res = await fetch(`${data.publicUrl}?t=${Date.now()}`)
      if (!res.ok) {
        setApplicationNote('No verification photos on file.')
        return
      }
      const record = await res.json() as Application
      setApplication(record)
      setApplicationNote('')
    } catch {
      setApplicationNote('No verification photos on file.')
    }
  }

  async function approve(id: number) {
    await supabase.from('profiles').update({ approved: true }).eq('id', id)
    setProfiles(prev => prev.map(p => p.id === id ? { ...p, approved: true } : p))
  }

  async function reject(id: number) {
    await supabase.from('profiles').update({ is_seller: false, approved: false }).eq('id', id)
    setProfiles(prev => prev.map(p => p.id === id ? { ...p, is_seller: false, approved: false } : p))
  }


  async function log(action: string, target: string) {
    await supabase.from('logs').insert({ actor: myEmail || 'unknown', action, target })
  }

  async function toggleBan(id: number, banned: boolean) {
    const profile = profiles.find(p => p.id === id)
    await supabase.from('profiles').update({ banned }).eq('id', id)
    log(banned ? 'banned' : 'unbanned', profile?.username || String(id))
    if (banned && profile?.ip) {
      await supabase.from('banned_ips').insert({ ip: profile.ip }).select()
    }
    setProfiles(prev => prev.map(p => p.id === id ? { ...p, banned } : p))
  }

  if (!allowed) return null
  if (loading) return <main className="min-h-screen bg-black text-white p-6">Loading...</main>

  const pending = profiles.filter(p => p.is_seller && !p.approved)
  const staffList = profiles.filter(p => p.role === 'admin' || p.role === 'mod')
  const reviewerList = profiles.filter(p => p.role === 'reviewer')
  const q = search.toLowerCase()
  const filtered = profiles.filter(p =>
    (p.username || '').toLowerCase().includes(q) ||
    (p.display_name || '').toLowerCase().includes(q)
  )

  const canApprove = isOwner || myRole === 'admin' || myRole === 'reviewer' || myRole === 'mod'
  const canBan = isOwner || myRole === 'admin' || myRole === 'mod'
  
  function rank(r?: string) {
    if (r === 'admin') return 3
    if (r === 'mod') return 2
    if (r === 'reviewer') return 1
    return 0
  }

  function canManage(targetRole?: string) {
    if (isOwner) return true
    return rank(myRole) > rank(targetRole)
  }

  const canSetRoles = isOwner

  return (
    <main className="min-h-screen bg-black text-white p-6">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">Admin</h1>
          <div className="text-sm text-zinc-500">Users: {profiles.length} · Staff: {staffList.length} · Reviewers: {reviewerList.length}</div>
        <div className="text-sm text-zinc-500">You: {isOwner ? 'owner' : myRole}</div>
      </div>

      <div className="flex gap-6 border-b border-zinc-800 mb-4">
        <button onClick={() => setTab('pending')} className={`pb-2 ${tab === 'pending' ? 'border-b-2 border-purple-400 text-purple-400' : 'text-zinc-400'}`}>
          Pending ({pending.length})
        </button>
        <button onClick={() => setTab('users')} className={`pb-2 ${tab === 'users' ? 'border-b-2 border-purple-400 text-purple-400' : 'text-zinc-400'}`}>
          All users
        </button>
        <button onClick={() => setTab('staff')} className={`pb-2 ${tab === 'staff' ? 'border-b-2 border-purple-400 text-purple-400' : 'text-zinc-400'}`}>
          Staff ({staffList.length})
        </button>
        <button onClick={() => setTab('reviewers')} className={`pb-2 ${tab === 'reviewers' ? 'border-b-2 border-purple-400 text-purple-400' : 'text-zinc-400'}`}>
          Reviewers ({reviewerList.length})
        </button>
      </div>

      <input
        type="text"
        placeholder="Search username or name..."
        value={search}
        onChange={e => setSearch(e.target.value)}
        className="w-full max-w-md mb-4 p-3 rounded-xl bg-zinc-900 border border-zinc-800 text-sm"
      />

      {tab === 'pending' && (
        <div className="space-y-2">
          {pending.length === 0 ? <p className="text-zinc-500">No pending sellers</p> : pending.filter(p =>
            (p.username || '').toLowerCase().includes(q) || (p.display_name || '').toLowerCase().includes(q)
          ).map(p => (
            <div key={p.id} className="admin-pending">
              <div className="flex items-center justify-between gap-3 pr-3">
                <button type="button" className="admin-pending-head" onClick={() => openApplication(p)} aria-expanded={openId === p.id}>
                  <div>
                    <div className="font-medium">{p.username || '—'}</div>
                    <div className="text-sm text-zinc-400">{p.display_name} · {p.bio || 'No bio'}</div>
                  </div>
                  <span className="text-sm text-zinc-500">{openId === p.id ? 'Hide' : 'Details'}</span>
                </button>
                {canApprove && (
                  <div className="flex gap-2">
                    <button onClick={() => approve(p.id)} className="bg-purple-500 text-black px-3 py-1 rounded-lg text-sm">Approve</button>
                    <button onClick={() => reject(p.id)} className="border border-zinc-700 px-3 py-1 rounded-lg text-sm">Reject</button>
                  </div>
                )}
              </div>
              {openId === p.id && (
                <div className="admin-pending-body">
                  <h3>Applicant</h3>
                  <p>{p.display_name || 'No display name'} · @{p.username || 'no username'}</p>
                  {p.bio && <p>{p.bio}</p>}
                  {applicationNote && <p>{applicationNote}</p>}
                  {application && (
                    <>
                      <h3>Services</h3>
                      <p>{application.services?.length ? application.services.join(', ') : 'None selected'}</p>
                      {application.submittedAt && (
                        <>
                          <h3>Submitted</h3>
                          <p>{new Date(application.submittedAt).toLocaleString()}</p>
                        </>
                      )}
                      <h3>Face photo</h3>
                      <div className="admin-photos">
                        {application.faceUrl ? <img src={application.faceUrl} alt="Face photo" /> : <p>No face photo</p>}
                      </div>
                      <h3>Photo ID</h3>
                      <div className="admin-photos">
                        {application.idUrl ? <img src={application.idUrl} alt="Photo ID" /> : <p>No ID photo</p>}
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {tab === 'staff' && (
        <div className="space-y-2">
          {staffList.map(p => (
            <div key={p.id} className="bg-zinc-900 rounded-xl p-4 flex items-center justify-between">
              <div>
                <div className="font-semibold">{p.display_name || p.username}</div>
                <div className="text-sm text-zinc-500">@{p.username} · {p.role}</div>
              </div>
            </div>
          ))}
          {staffList.length === 0 && <p className="text-zinc-500">No staff</p>}
        </div>
      )}
      {tab === 'reviewers' && (
        <div className="space-y-2">
          {reviewerList.map(p => (
            <div key={p.id} className="bg-zinc-900 rounded-xl p-4 flex items-center justify-between">
              <div>
                <div className="font-semibold">{p.display_name || p.username}</div>
                <div className="text-sm text-zinc-500">@{p.username} · reviewer</div>
              </div>
            </div>
          ))}
          {reviewerList.length === 0 && <p className="text-zinc-500">No reviewers</p>}
        </div>
      )}
      {tab === 'users' && (
        <div className="space-y-2">
          {filtered.map(p => (
            <div key={p.id} className="flex items-center justify-between bg-zinc-900 p-4 rounded-xl text-sm">
              <div>
                <div className="font-medium">{p.username || 'no username'}</div>
                <div className="text-zinc-500">{p.display_name || '—'} · {p.role || 'user'}{p.banned ? ' · banned' : ''}</div>
              </div>
              <div className="flex gap-2 items-center">
                {canManage(p.role) && (
                  <select
                    value={p.role || 'user'}
                    onChange={e => setRole(p.id, e.target.value)}
                    className="bg-black border border-zinc-700 rounded-lg px-2 py-1"
                  >
                    <option value="user">user</option>
                    <option value="reviewer">reviewer</option>
                    <option value="mod">mod</option>
                    <option value="admin">admin</option>
                  </select>
                )}
                {canBan && (!p.role || p.role === 'user') && (
                  <button
                    onClick={() => toggleBan(p.id, !p.banned)}
                    className="border border-zinc-700 px-3 py-1 rounded-lg"
                  >
                    {p.banned ? 'Unban' : 'Ban'}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </main>
  )
}
