// The shared rules are a module. The other files are plain scripts that use it.
try {
  await import('/core.js');
  for (const name of ['digits', 'reader', 'import', 'icons', 'lib/qrcode', 'app'])
    await new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = '/' + name + '.js';
      script.onload = resolve;
      script.onerror = reject;
      document.head.appendChild(script);
    });
} catch {
  document.getElementById('main').innerHTML =
    '<p class="center">Could not load Sofra. <a href="/">Try again</a></p>';
}
