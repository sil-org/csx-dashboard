import { useAuth } from '../context/AuthContext'
import { sendEmail, feedbackEmailSubject, feedbackEmailHtml } from '../lib/email'
import FeedbackWidget from '../components/FeedbackWidget'
import AppLayout from '../components/AppLayout'
import { getLinks } from '../navLinks'

// Replace with wherever your app wants feedback to land, and swap in your
// app's real name (used in the email subject/body and the sidebar header).
const APP_NAME = 'SIL App Template'
const FEEDBACK_TO = 'kate_brenner@sil.org'

export default function Dashboard() {
  const { profile } = useAuth()

  return (
    <AppLayout appName={APP_NAME} links={getLinks()}>
      <div className="p-8">
        <div className="max-w-2xl mx-auto bg-white rounded-2xl shadow-lg p-10">
          <h1 className="font-display text-2xl font-bold text-brand mb-2">Dashboard</h1>
          <p className="text-gray-500">Signed in as {profile?.display_name} ({profile?.primary_email})</p>
        </div>
      </div>

      <FeedbackWidget onSend={({ rating, comment }) => sendEmail({
        to: FEEDBACK_TO,
        subject: feedbackEmailSubject(APP_NAME),
        html: feedbackEmailHtml({ appName: APP_NAME, rating, message: comment, userEmail: profile?.primary_email, page: window.location.href }),
      })} />
    </AppLayout>
  )
}
