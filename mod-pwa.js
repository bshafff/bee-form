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

  if (document.getElementById('installBtn')) return;

  const btn = document.createElement('button');
  btn.textContent = '⬇️ Install Aplikasi';
  btn.id = 'installBtn';
  btn.style.cssText = `
    position:fixed; bottom:calc(var(--nav-h) + 24px); left:50%;
    transform:translateX(-50%);
    background:#2d5016; color:white;
    padding:12px 24px; border:none;
    border-radius:30px; font-weight:700;
    font-size:14px;
    box-shadow:0 4px 12px rgba(0,0,0,0.3);
    z-index:9999; cursor:pointer;
  `;

  btn.onclick = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    console.log('User choice:', outcome);
    deferredPrompt = null;
    btn.remove();
  };

  document.body.appendChild(btn);
});

window.addEventListener('appinstalled', () => {
  console.log('✅ PWA berhasil di-install');
  const btn = document.getElementById('installBtn');
  if (btn) btn.remove();
});
