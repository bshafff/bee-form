// mod-pwa.js — service worker & install PWA

// ============================================
// SERVICE WORKER
// ============================================

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { scope: './' })
      .then(reg => console.log('✅ SW registered:', reg.scope))
      .catch(err => console.error('❌ SW gagal:', err));
  });
}

// ============================================
// PWA INSTALL
// ============================================

let deferredPrompt = null;

window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  deferredPrompt = e;

  showBanner({
    id: 'install',
    icon: '⬇️',
    title: 'Pasang aplikasi',
    message: 'Buka lebih cepat dari layar utama HP.',
    action: 'Pasang',
    onAction: async () => {
      if (!deferredPrompt) return;
      hideBanner('install');
      deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      console.log('User choice:', outcome);
      deferredPrompt = null;
    }
  });
});

window.addEventListener('appinstalled', () => {
  console.log('✅ PWA berhasil di-install');
  hideBanner('install');
});
