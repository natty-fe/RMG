import { PageHeader } from '../../components/StaffChrome'
import CameraWall from '../../components/CameraWall'
import { useLang } from '../../lib/i18n'

// The manager's live camera views on their own page. A click opens a camera full screen.
export default function Cameras() {
  const { t } = useLang()
  return (
    <div className="space-y-5">
      <PageHeader title={t('cam_page')} desc={t('cam_page_d')} />
      <section className="clay p-4 sm:p-5">
        <CameraWall wide />
      </section>
    </div>
  )
}
