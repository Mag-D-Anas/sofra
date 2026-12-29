'use client';
import { useEffect } from 'react';

// Keep the DOM controller isolated from React's initial hydration.
export default function Sofra() {
  useEffect(() => {
    const root = document.getElementById('main');
    if (!root || root.dataset.started) return;
    root.dataset.started = '1';
    async function load() {
      for (const url of ['core', 'digits', 'reader', 'import', 'icons', 'lib/qrcode', 'app']) {
        await new Promise<void>((resolve, reject) => {
          const script = document.createElement('script');
          script.src = '/' + url + '.js?v=3';
          script.onload = () => resolve();
          script.onerror = reject;
          document.head.appendChild(script);
        });
      }
    }
    load().catch(() => {
      root.innerHTML = '<p class="center">Could not load Sofra. <a href="">Try again</a></p>';
    });
  }, []);
  return (
    <>
      <header id="header" />
      <main id="main">
        <div className="loading" />
      </main>
      <dialog id="modal" />
      <div id="toast" role="status" aria-live="polite" />
      <input type="file" accept="image/*" id="upload" hidden />
    </>
  );
}
