import { Navigate } from 'react-router-dom'
import { PageHeader } from '../../components/StaffChrome'
import { useLang } from '../../lib/i18n'
import { getSession } from '../../lib/session'
import { RestaurantProfile } from './BranchSetup'
import { RestaurantSettings } from './Settings'

export default function RestaurantProfilePage() {
  const { t } = useLang()
  const session = getSession()
  if (!session) return <Navigate to="/staff" replace />
  // Legal identity and tax details are owner-only controls.
  if (!session.roles.includes('owner')) return <Navigate to="/staff/manager" replace />

  return (
    <div className="max-w-3xl space-y-5">
      <PageHeader title={t('set_restaurant_profile')} desc={t('set_restaurant_profile_d')} />
      <RestaurantProfile />
      <RestaurantSettings />
    </div>
  )
}
