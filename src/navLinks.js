import { LayoutDashboard, Settings } from 'lucide-react'

// Example nav for AppLayout — replace with your app's actual pages.
// `adminOnly` links are hidden unless profile.role === 'admin'.
export function getLinks() {
  return [
    { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/admin', label: 'Admin', icon: Settings, adminOnly: true },
  ]
}
