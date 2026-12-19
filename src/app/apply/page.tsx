'use client'
import { useEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useRouter } from 'next/navigation'
import Link from 'next/link'

const OPTIONS = ['Cam shows', 'Voice calls', 'Feet', 'Teasing', 'Sleep calls']
const STEPS = ['Start', 'Services', 'Face photo', 'Photo ID']

export default function Apply() {
  const [step, setStep] = useState(0)
  const [services, setServices] = useState<string[]>([])
  const [face, setFace] = useState<File | null>(null)
  const [idPhoto, setIdPhoto] = useState<File | null>(null)
  const [facePreview, setFacePreview] = useState('')
  const [idPreview, setIdPreview] = useState('')
  const [over, setOver] = useState(false)
  const [loading, setLoading] = useState(false)
  const [msg, setMsg] = useState('')
  const [userId, setUserId] = useState<string | null>(null)
  const [status, setStatus] = useState<'form' | 'pending' | 'approved'>('form')
  const faceInput = useRef<HTMLInputElement>(null)
  const idInput = useRef<HTMLInputElement>(null)
  const router = useRouter()

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) { router.push('/'); return }
      const { data: prof } = await supabase.from('profiles').select('banned, is_seller, approved').eq('user_id', data.user.id).maybeSingle()
      if (prof?.banned) { alert('Account banned'); router.push('/'); return }
      if (prof?.is_seller && prof?.approved) setStatus('approved')
      else if (prof?.is_seller) setStatus('pending')
      setUserId(data.user.id)
    })
  }, [router])

  useEffect(() => {
    return () => {
      if (facePreview) URL.revokeObjectURL(facePreview)
      if (idPreview) URL.revokeObjectURL(idPreview)
    }
  }, [facePreview, idPreview])

  function toggle(service: string) {
    setServices(prev => prev.includes(service) ? prev.filter(item => item !== service) : [...prev, service])
  }

  function takeImage(file: File | undefined, kind: 'face' | 'id') {
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setMsg('Use an image file.')
      return
    }
    setMsg('')
    const preview = URL.createObjectURL(file)
    if (kind === 'face') {
      if (facePreview) URL.revokeObjectURL(facePreview)
      setFace(file)
      setFacePreview(preview)
    } else {
      if (idPreview) URL.revokeObjectURL(idPreview)
      setIdPhoto(file)
      setIdPreview(preview)
    }
  }

  function canContinue() {
    if (step === 1) return services.length > 0
    if (step === 2) return !!face
    if (step === 3) return !!idPhoto
    return true
  }

  async function upload(file: File, path: string) {
    const { error } = await supabase.storage.from('profiles').upload(path, file, { upsert: true, contentType: file.type })
    if (error) throw new Error(error.message)
    return supabase.storage.from('profiles').getPublicUrl(path).data.publicUrl
  }

  async function submit() {
    if (!userId || !face || !idPhoto) return
    setLoading(true)
    setMsg('')
    try {
      const faceExt = face.name.split('.').pop() || 'jpg'
      const idExt = idPhoto.name.split('.').pop() || 'jpg'
      const faceUrl = await upload(face, `applications/${userId}/face.${faceExt}`)
      const idUrl = await upload(idPhoto, `applications/${userId}/id.${idExt}`)
      const record = new Blob([JSON.stringify({
        services,
        faceUrl,
        idUrl,
        submittedAt: new Date().toISOString()
      })], { type: 'application/json' })
      const { error: recordError } = await supabase.storage.from('profiles').upload(`applications/${userId}/application.json`, record, { upsert: true, contentType: 'application/json' })
      if (recordError) throw new Error(recordError.message)
      const { error } = await supabase.from('profiles').update({ is_seller: true, approved: false }).eq('user_id', userId)
      if (error) throw new Error(error.message)
      setStatus('pending')
    } catch (error) {
      setMsg(error instanceof Error ? error.message : 'Application could not be submitted.')
    }
    setLoading(false)
  }

  function next() {
    if (!canContinue() || loading) return
    if (step === 3) { submit(); return }
    setStep(step + 1)
    setOver(false)
  }

  const dropKind = step === 3 ? 'id' : 'face'
  const preview = dropKind === 'face' ? facePreview : idPreview

  return (
    <main className="landing apply-app text-white">
      <div className="orb orb-a" />
      <div className="orb orb-b" />
      <div className="grid-fade" />
      <header className="apply-bar">
        <Link href="/" className="brand-lockup">
          <span className="logo-mark">C</span>
          <span className="brand">Camly</span>
        </Link>
      </header>

      <section className="apply-shell">
        {status !== 'form' ? (
          <div className="apply-done rise">
            <p className="modal-kicker">Apply to sell</p>
            <h1>{status === 'approved' ? 'You are already a seller' : 'Application submitted'}</h1>
            <p>{status === 'approved' ? 'Your seller profile is approved.' : 'We’ll review your photos and services.'}</p>
            <Link href="/" className="btn-modal apply-continue">Back home</Link>
          </div>
        ) : (
          <>
            <ol className="apply-timeline" aria-label="Application progress">
              {STEPS.map((label, index) => (
                <li key={label} className={index < step ? 'done' : index === step ? 'current' : ''}>
                  <span>{index + 1}</span>
                  {index < STEPS.length - 1 && <i className={index < step ? 'apply-line filled' : 'apply-line'} aria-hidden="true" />}
                  <em>{label}</em>
                </li>
              ))}
            </ol>

            <div key={step} className="apply-step rise">
              {step === 0 && (
                <div className="apply-intro">
                  <h1 className="hero-title">
                    <span className="glow-phrase apply-glow">
                      <span className="glow-word" tabIndex={0}>Apply to sell</span>
                    </span>
                  </h1>
                  <p className="lede">A short application, then a review before you can sell.</p>
                </div>
              )}

              {step === 1 && (
                <div className="apply-panel">
                  <p className="modal-kicker">Services</p>
                  <h1>What do you offer?</h1>
                  <p className="apply-copy">Choose every service you want to sell.</p>
                  <div className="apply-choices">
                    {OPTIONS.map(option => (
                      <button
                        key={option}
                        type="button"
                        className={services.includes(option) ? 'apply-choice on' : 'apply-choice'}
                        aria-pressed={services.includes(option)}
                        onClick={() => toggle(option)}
                      >
                        {option}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {step === 2 && (
                <div className="apply-panel">
                  <p className="modal-kicker">Identity</p>
                  <h1>Verify your identity</h1>
                  <p className="apply-copy">To prevent impersonation and maintain a safe, secure, and trustworthy community, we require all sellers to verify their identity. This helps protect everyone on the platform from fraudulent or misleading accounts.</p>
                  <p className="apply-copy strong">To begin, please submit a clear photo of your face.</p>
                </div>
              )}

              {step === 3 && (
                <div className="apply-panel">
                  <p className="modal-kicker">Photo ID</p>
                  <h1>Verify Your Identity with a Photo ID</h1>
                  <p className="apply-copy">As a final step in our identity verification process, please submit a photo of yourself holding a valid, government-issued photo ID next to your face. This allows us to confirm that the identification document belongs to you and matches your appearance.</p>
                  <p className="apply-copy">For your privacy, you may blur sensitive personal information, such as your ID number and home address. However, what does need to be visible is the id photo, and your birthdate, everything else can be blurred.</p>
                </div>
              )}

              {(step === 2 || step === 3) && (
                <button
                  type="button"
                  className={`apply-drop${over ? ' over' : ''}${preview ? ' filled' : ''}`}
                  onClick={() => (dropKind === 'face' ? faceInput : idInput).current?.click()}
                  onDragOver={e => { e.preventDefault(); setOver(true) }}
                  onDragLeave={() => setOver(false)}
                  onDrop={e => {
                    e.preventDefault()
                    setOver(false)
                    takeImage(e.dataTransfer.files[0], dropKind)
                  }}
                >
                  {preview ? <img src={preview} alt="" /> : <span>Click to submit or drag a photo here</span>}
                </button>
              )}
              <input ref={faceInput} type="file" accept="image/*" hidden onChange={e => { takeImage(e.target.files?.[0], 'face'); e.target.value = '' }} />
              <input ref={idInput} type="file" accept="image/*" hidden onChange={e => { takeImage(e.target.files?.[0], 'id'); e.target.value = '' }} />

              {msg && <p className="apply-error">{msg}</p>}

              <div className="apply-actions">
                {step > 0 && (
                  <button type="button" className="apply-back" onClick={() => { setStep(step - 1); setMsg('') }} disabled={loading}>Back</button>
                )}
                <button type="button" className="btn-modal apply-continue" onClick={next} disabled={!userId || !canContinue() || loading}>
                  {loading ? 'Submitting…' : step === 3 ? 'Submit' : 'Continue'}
                </button>
              </div>
            </div>
          </>
        )}
      </section>
    </main>
  )
}
