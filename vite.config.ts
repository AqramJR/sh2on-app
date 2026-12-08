import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      includeAssets: ['favicon.svg', 'icons/apple-touch-icon.png', 'fonts/*.woff2'],
      manifest: {
        id: '/',
        name: 'متابعة الإجازات والتشغيل',
        short_name: 'الإجازات',
        description:
          'نظام متابعة الإجازات والأذونات والحضور اليومي — يعمل على الموبايل ومتاح للطباعة',
        lang: 'ar',
        dir: 'rtl',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait-primary',
        theme_color: '#0d3b4f',
        background_color: '#f3f6f8',
        categories: ['business', 'productivity'],
        prefer_related_applications: false,
        icons: [
          {
            src: '/icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
        screenshots: [
          {
            src: '/screenshots/app-narrow-dashboard.png',
            sizes: '1080x1920',
            type: 'image/png',
            form_factor: 'narrow',
            label: 'لوحة المتابعة اليومية',
          },
          {
            src: '/screenshots/app-narrow-daily.png',
            sizes: '1080x1920',
            type: 'image/png',
            form_factor: 'narrow',
            label: 'الحضور اليومي حسب الدفعات والخدمات',
          },
          {
            src: '/screenshots/app-wide-dashboard.png',
            sizes: '1280x800',
            type: 'image/png',
            form_factor: 'wide',
            label: 'لوحة المتابعة على الكمبيوتر',
          },
        ],
        shortcuts: [
          {
            name: 'الحضور اليومي',
            short_name: 'الحضور',
            description: 'قوائم الحضور والإجازات لهذا اليوم',
            url: '/#/daily',
            icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }],
          },
          {
            name: 'الأفراد',
            short_name: 'الأفراد',
            description: 'بحث وتعديل بيانات الأفراد',
            url: '/#/employees',
            icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }],
          },
          {
            name: 'الأذونات',
            short_name: 'الأذونات',
            description: 'سجل الأذونات وحالاتها',
            url: '/#/permits',
            icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }],
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,webmanifest,xlsx}'],
        // Install-dialog screenshots are only fetched by the browser at install
        // time, so keep them out of the offline precache.
        globIgnores: ['screenshots/**'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/__\//],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
      },
    }),
  ],
})
