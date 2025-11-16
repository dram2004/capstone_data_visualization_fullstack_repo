import { Montserrat } from 'next/font/google';
import './globals.css';
import ThemeRegistry from '@/components/ThemeRegistry';
import { AuthProvider } from '@/context/AuthContext';
import { NotificationProvider } from '@/context/NotificationContext';
import EmergencyModal from '@/components/EmergencyModal';

const montserrat = Montserrat({
  subsets: ['latin'],
  weight: ['300', '400', '500', '700'],
  display: 'swap',
  variable: '--font-montserrat',
});

// --- Metadata (Correct Next.js 16+ Method) ---
export const metadata = {
  title: 'GuardianSense',
  description: 'GuardianSense Dashboard',
  manifest: '/manifest.json', // This tells the browser to look for your manifest

  // This tells iOS/Apple devices what to do (fixes 404s)
  icons: {
    icon: '/icon-192x192.png',     // Standard icon for browsers
    apple: '/apple-touch-icon.png', // Icon for "Add to Home Screen"
  },

  // This handles the <meta> tags for PWA on iOS
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'GuardianSense',
  },
};

// --- Viewport (Correct Next.js 16+ Method) ---
// This fixes the "themeColor" warning
export const viewport = {
  themeColor: '#500000',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={montserrat.variable}>
      <body>
        <AuthProvider>
          {/* 2. Wrap the app in the NotificationProvider */}
          <NotificationProvider>
            <ThemeRegistry>
              {children}
              {/* 3. Add the Modal component here */}
              <EmergencyModal />
            </ThemeRegistry>
          </NotificationProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
