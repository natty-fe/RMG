import { useRef, useState } from 'react'
import { Building2, Camera, Trash2 } from 'lucide-react'
import { Navigate } from 'react-router-dom'
import Avatar from '../../components/Avatar'
import AccountCard from '../../components/AccountCard'
import { PersonalSettings } from './Settings'
import { Button } from '../../components/ui'
import { PageHeader } from '../../components/StaffChrome'
import { useLang } from '../../lib/i18n'
import { useStore } from '../../lib/store'
import { getSession } from '../../lib/session'
import { toSquareWebp } from '../../lib/image'

export default function StaffProfile() {
  const { t } = useLang()
  const { profiles, setPhoto } = useStore()
  const session = getSession()
  const fileRef = useRef(null)
  const [photoError, setPhotoError] = useState('')
  const [photoBusy, setPhotoBusy] = useState(false)
  const [photoPreview, setPhotoPreview] = useState(undefined)
  if (!session) return <Navigate to="/staff" replace />
  const ownProfile = profiles?.[session.id]
  // The session is updated as soon as a photo is saved. A floor refresh can briefly
  // contain an older directory entry, so it must not hide the remove action or revert it.
  const currentPhoto = Object.hasOwn(session, 'photo') ? session.photo : ownProfile?.photo
  const hasPhoto = Boolean(currentPhoto)

  return (
    <div className="max-w-3xl space-y-5">
      <PageHeader title={t('set_personal_profile')} desc={t('set_personal_profile_d')} />
      <section className="flex flex-col items-center gap-4 clay p-5 text-center sm:flex-row sm:text-left">
        <Avatar staffId={session.id} name={session.name} size={88} profile={photoPreview === undefined ? undefined : { ...ownProfile, photo: photoPreview }} />
        <div className="min-w-0 flex-1">
          <p className="font-display text-xl font-bold">{session.name}</p>
          <p className="text-muted-foreground"><span className="font-mono text-sm">{session.id}</span> · {session.roles.map((r) => t(`role_${r}`)).join(', ')}</p>
          <p className="mt-1 flex items-center justify-center gap-1.5 text-sm text-muted-foreground sm:justify-start"><Building2 size={14} aria-hidden="true" /> {session.branch}</p>
        </div>
        <div className="w-full shrink-0 sm:w-52">
          <input ref={fileRef} type="file" accept="image/*" className="hidden" disabled={photoBusy} onChange={async (e) => {
            const file = e.target.files?.[0]
            if (file) {
              const previousPhoto = currentPhoto
              const previewUrl = URL.createObjectURL(file)
              setPhotoPreview(previewUrl)
              setPhotoBusy(true)
              setPhotoError('')
              try {
                const photo = await toSquareWebp(file)
                setPhotoPreview(photo)
                await setPhoto(session.id, photo)
                setPhotoPreview(undefined)
              } catch (error) {
                setPhotoPreview(previousPhoto ?? null)
                setPhotoError(error.message || t('acc_failed'))
              } finally {
                URL.revokeObjectURL(previewUrl)
                setPhotoBusy(false)
              }
            }
            e.target.value = ''
          }} />
          <Button variant="secondary" className="w-full" disabled={photoBusy} onClick={() => fileRef.current?.click()}><Camera size={17} aria-hidden="true" /> {photoBusy ? t('acc_saving') : hasPhoto ? t('set_photo_change') : t('set_photo_add')}</Button>
          <Button variant="ghost" className="mt-2 w-full" disabled={!hasPhoto || photoBusy} onClick={async () => {
            const previousPhoto = currentPhoto
            setPhotoPreview(null)
            setPhotoBusy(true)
            setPhotoError('')
            try { await setPhoto(session.id, null); setPhotoPreview(undefined) }
            catch (error) { setPhotoPreview(previousPhoto); setPhotoError(error.message || t('acc_failed')) }
            finally { setPhotoBusy(false) }
          }}><Trash2 size={17} aria-hidden="true" /> {t('set_photo_remove')}</Button>
          {photoError && <p role="alert" className="pt-2 text-left text-sm font-semibold">{photoError}</p>}
        </div>
      </section>
      <AccountCard />
      <PersonalSettings />
    </div>
  )
}
