import AppLayout from '../../components/AppLayout'
import { getLinks } from '../../navLinks'

export default function AdminDashboard() {
  return (
    <AppLayout appName="SIL App Template" links={getLinks()}>
      <div className="p-8">
        <div className="max-w-2xl mx-auto bg-white rounded-2xl shadow-lg p-10">
          <h1 className="font-display text-2xl font-bold text-brand mb-2">Admin</h1>
          <p className="text-gray-500">Admin-only area. Build out your admin views here.</p>
        </div>
      </div>
    </AppLayout>
  )
}
