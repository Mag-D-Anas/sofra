'use strict';
(() => {
  const $ = (q) => document.querySelector(q),
    main = $('#main'),
    dialog = $('#modal'),
    header = $('#header');
  const C = Sofra;
  const safeStorage = {
    get(k) {
      try {
        return localStorage.getItem('sofra:' + k);
      } catch {
        return null;
      }
    },
    set(k, v) {
      try {
        localStorage.setItem('sofra:' + k, v);
      } catch {}
    },
  };
  let ar = safeStorage.get('language') === 'ar';
  let current = 'home',
    room = null,
    demo = null,
    draft = null,
    activeId = null,
    signed = false,
    login = '',
    logout = '',
    invite = '',
    device = '',
    payFilter = 'all',
    historyBills = [],
    filter = 'all',
    busy = false,
    offline = false,
    epoch = 0,
    toastTimer,
    modalRev,
    scanJob = 0,
    scanReport = null,
    turns = 0,
    receiptPhoto = '',
    activeScanner = null,
    previewImage = '',
    scanType = 'eng+ara';
  const t = (en, arabic) => (ar ? arabic : en);
  const esc = (v) =>
    String(v ?? '').replace(
      /[&<>"']/g,
      (s) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[s],
    );
  const named = (v) => '<bdi>' + esc(v) + '</bdi>';
  const icon = (name, n = 19) =>
    name
      ? '<svg class="icon" aria-hidden="true" width="' +
        n +
        '" height="' +
        n +
        '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' +
        glyphs[name] +
        '</svg>'
      : '';
  const button = (action, label, symbol = '', cls = 'btn', extra = '') =>
    '<button type="button" data-do="' +
    action +
    '" class="' +
    cls +
    '" ' +
    extra +
    '>' +
    icon(symbol) +
    '<span>' +
    label +
    '</span></button>';
  const tool = (action, label, symbol, extra = '', cls = 'tool') =>
    '<button type="button" class="' +
    cls +
    '" data-do="' +
    action +
    '" title="' +
    esc(label) +
    '" aria-label="' +
    esc(label) +
    '" ' +
    extra +
    '>' +
    icon(symbol) +
    '</button>';
  const each = (items, fn) => items.map(fn).join('');
  const field = (label, html, hint = '') =>
    '<label class="field"><span>' +
    label +
    '</span>' +
    html +
    (hint ? '<small>' + hint + '</small>' : '') +
    '</label>';
  const inp = (key, val = '', ph = '', extra = '') =>
    '<input dir="auto" data-field="' +
    key +
    '" value="' +
    esc(val) +
    '" placeholder="' +
    esc(ph) +
    '" ' +
    extra +
    '>';
  const nstr = (n) =>
    n == null ? '' : String(Math.floor(n / 100)) + (n % 100 ? '.' + String(n % 100).padStart(2, '0') : '');
  const plain = (n) => (n / 100).toFixed(2);
  const price = (n) =>
    '<bdi class="num" dir="ltr">' +
    (n < 0 ? '−' : '') +
    (Math.abs(n) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) +
    '</bdi>';
  const amt = (n) => '<span class="amt" dir="ltr"><span class="egp">EGP</span> ' + price(n) + '</span>';
  const row = (a, b, cls = '') =>
    '<div class="pair ' + cls + '"><span>' + a + '</span><strong>' + b + '</strong></div>';
  const timeLabel = (stamp) =>
    new Date(stamp).toLocaleString(ar ? 'ar-EG' : 'en-GB', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  function signIn(cls = 'btn simple') {
    return login
      ? '<a class="' +
          cls +
          '" target="_top" href="' +
          esc(login) +
          '">' +
          icon('lock', 16) +
          t('Host sign in', 'دخول المنظم') +
          '</a>'
      : '';
  }
  const avatar = (p) =>
    '<span aria-hidden="true" class="avatar color' +
    p.color +
    '">' +
    esc(Array.from(p.name)[0].toUpperCase()) +
    '</span>';
  const hostTag = () => '<span class="tiny">' + t('Host', 'المنظم') + '</span>';
  const fees = () => ({
    delivery: t('Delivery', 'التوصيل'),
    service: t('Service', 'الخدمة'),
    tax: t('Tax', 'الضريبة'),
    discount: t('Discount', 'الخصم'),
  });
  const titles = () => ({
    open: t('Picking items', 'اختيار الأصناف'),
    collecting: t('Collecting', 'جاري التحصيل'),
    settled: t('Settled', 'تم السداد'),
  });
  const myId = () => room?.me;
  const isHost = () => myId() === 0;
  const byId = (id) => room.people.find((p) => p.id === id);
  const helpButton = () => tool('help', t('How it works', 'طريقة الاستخدام'), 'circle-help');
  const language = () => button('language', t('العربية', 'English'), 'globe', 'btn simple language');
  const dateLabel = (timestamp) =>
    new Date(timestamp).toLocaleDateString(ar ? 'ar-EG' : 'en-GB', { day: 'numeric', month: 'short' });
  const names = ['Marwan', 'Mariam', 'Omar', 'Salma'];
  const translated = (code) =>
    ({
      title: t('Give the bill a name.', 'اكتب اسم الفاتورة.'),
      name: t('Enter your name.', 'اكتب اسمك.'),
      items: t(
        'Add at least one priced item. Check names, quantities and line totals.',
        'أضف صنف بسعر وتأكد من الاسم والكمية وإجمالي كل صنف.',
      ),
      fees: t('Enter valid charges in EGP.', 'راجع قيمة المصاريف بالجنيه.'),
      pay: t(
        'Use an InstaPay share link from ipn.eg, an address ending in @instapay or leave it blank.',
        'استخدم رابط إنستاباي من ipn.eg أو عنوان ينتهي بـ @instapay أو اتركه فارغاً.',
      ),
      discount: t('Discount cannot exceed food cost.', 'الخصم أكبر من ثمن الأكل.'),
      duplicate: t('That name is taken. Add a last initial.', 'الاسم مستخدم. أضف حرف من اسم العائلة.'),
      changed: t(
        'The bill changed. Review the latest numbers and try again.',
        'الفاتورة اتغيرت. راجع الأرقام الجديدة وحاول تاني.',
      ),
      taken: t(
        'That portion was just taken. Check the new quantities.',
        'حد اختار الجزء ده قبلك. راجع الكميات.',
      ),
      locked: t('The host has finalized this bill.', 'المنظم ثبّت الحساب.'),
      unclaimed: t('Assign every item before finalizing.', 'وزّع كل الأصناف قبل تثبيت الحساب.'),
      inUse: t(
        'Release the selected item first, or keep its split type and enough portions.',
        'ألغِ اختيار الصنف الأول أو احتفظ بنوع التقسيم والكمية المطلوبة.',
      ),
      hasPaid: t(
        'Resolve all pending and recorded payments before reopening.',
        'راجع كل المدفوعات المسجلة قبل إعادة الفتح.',
      ),
      badImport: t(
        'Use one item per line, like 2|Tea|30. Copy the request for the full format.',
        'اكتب كل صنف في سطر زي 2|شاي|30. انسخ الطلب للشكل الكامل.',
      ),
      reviewReceipt: t(
        'Check your items and correct the difference against the receipt.',
        'راجع الأصناف وصحح الفرق عن الفاتورة.',
      ),
      submitted: t(
        'This selection is saved for payment. Clear the pending payment before making changes.',
        'الاختيارات اتحفظت للدفع. ألغِ طلب الدفع الأول عشان تعدّل.',
      ),
      checkTransfer: t(
        'Check the earlier transfer with the host before paying again.',
        'راجع التحويل الأول مع المنظم قبل ما تدفع تاني.',
      ),
      nothing: t('Choose an item first.', 'اختار صنف الأول.'),
      slow: t('Too many requests. Try again in a minute.', 'طلبات كثيرة. حاول بعد دقيقة.'),
      crowded: t('This bill has reached 100 people.', 'الفاتورة وصلت لـ ١٠٠ شخص.'),
      cookies: t('Allow cookies and refresh before joining.', 'اسمح بملفات تعريف الارتباط وحدّث الصفحة.'),
      missing: t(
        'Bill unavailable. Ask the host for a new invitation.',
        'الفاتورة غير متاحة. اطلب رابط جديد من المنظم.',
      ),
      forbidden: t('This device does not have permission.', 'الجهاز ده مش عنده صلاحية.'),
      access: t('Sign in as the organizer to create a bill.', 'سجّل الدخول كمنظم لإنشاء فاتورة.'),
      expired: t(
        'This invitation has expired. Ask the host for a fresh link.',
        'انتهت الدعوة. اطلب رابط جديد من المنظم.',
      ),
      offline: t('Can’t reach Sofra. Check your internet connection.', 'تعذّر الاتصال. تأكد من الإنترنت.'),
      server: t('Unable to save changes. Please try again.', 'تعذر حفظ التعديلات. جرّب تاني.'),
    })[code] || t('Check your entries and try again.', 'راجع البيانات وحاول مرة تانية.');
  function notify(text, err = false) {
    clearTimeout(toastTimer);
    const el = $('#toast');
    el.textContent = text;
    el.className = 'show' + (err ? ' bad' : '');
    toastTimer = setTimeout(() => (el.className = ''), err ? 5500 : 2800);
  }
  function displayError(e) {
    const el = dialog.open ? $('#modal .error') : $('#main .error');
    const text = translated(e.message);
    if (el) {
      el.textContent = text;
      el.scrollIntoView({ block: 'nearest' });
    } else notify(text, true);
  }
  function modal(title, html, cls = '') {
    dialog.className = cls;
    dialog.innerHTML =
      '<div class="modal-head"><h2 id="dialogTitle">' +
      title +
      '</h2>' +
      tool('close', t('Close', 'إغلاق'), 'x') +
      '</div>' +
      html +
      '<div role="alert" class="error"></div>';
    dialog.setAttribute('aria-labelledby', 'dialogTitle');
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
  }
  function close() {
    dialog.close();
    dialog.innerHTML = '';
    scanJob++;
    cloudRequest?.abort();
    cloudRequest = null;
    if (activeScanner) {
      activeScanner.terminate().catch(() => {});
      activeScanner = null;
    }
    scanReport = null;
    if (previewImage) {
      URL.revokeObjectURL(previewImage);
      previewImage = '';
    }
  }
  dialog.addEventListener('cancel', (e) => {
    e.preventDefault();
    close();
  });
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) {
      const r = dialog.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close();
    }
  });
  async function request(url, body) {
    const headers = { 'X-Sofra': '1' };
    if (invite && url.startsWith('/api/bills/')) {
      headers['X-Invite'] = invite;
      headers['X-Device'] = device;
    }
    if (body) headers['Content-Type'] = 'application/json';
    let r;
    try {
      r = await fetch(url, {
        method: body ? 'POST' : 'GET',
        cache: 'no-store',
        keepalive: body?.action === 'opened',
        headers,
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(10000),
      });
    } catch {
      throw Error('offline');
    }
    let d;
    try {
      d = await r.json();
    } catch {
      throw Error('offline');
    }
    if (!r.ok) throw Error(d.error || 'server');
    return d;
  }
  function top() {
    document.documentElement.lang = ar ? 'ar' : 'en';
    document.documentElement.dir = ar ? 'rtl' : 'ltr';
    const home = current === 'home';
    header.innerHTML =
      '<div class="wrap bar"><button type="button" class="brand" data-do="home" aria-label="Sofra"><img src="/mark.svg" width="41" height="41" alt="">Sofra</button><div class="actions head-actions">' +
      (home
        ? !signed
          ? signIn()
          : logout
            ? '<a href="' +
              esc(logout) +
              '" target="_top" class="btn simple">' +
              t('Sign out', 'تسجيل الخروج') +
              '</a>'
            : ''
        : current === 'room' && !demo && !isHost()
          ? ''
          : button('home', t('My bills', 'فواتيري'), 'receipt-text', 'btn simple history')) +
      language() +
      helpButton() +
      '</div></div>';
  }
  function render() {
    top();
    if (current === 'home') homePage();
    if (current === 'create') editor();
    if (current === 'room') room.invite ? invitation() : roomPage();

    if (current === 'failed') failure();
    if (current === 'loading') main.innerHTML = '<div class="loading"></div>';
  }
  function help() {
    modal(
      t('How Sofra works', 'إزاي تستخدم سفرة'),
      '<div class="steps">' +
        [
          [
            'scan-line',
            t('Add the order', 'أضف الطلب'),
            t(
              'Scan a receipt or paste the order. Check each quantity and enter the full price for that line.',
              'صوّر الفاتورة أو الصق الطلب. راجع الكمية واكتب إجمالي سعر كل سطر.',
            ),
          ],
          [
            'qr-code',
            t('Invite your team', 'شارك مع زملائك'),
            t(
              'Add names for personal links that open directly on each person’s items. Or share one group link and ask everyone to enter their name once. Links expire after seven days.',
              'اكتب الأسماء للحصول على روابط شخصية تفتح الاختيارات مباشرة، أو شارك رابط واحد وكل شخص يكتب اسمه مرة. الروابط صالحة لمدة أسبوع.',
            ),
          ],
          [
            'utensils',
            t('Pick your food', 'اختار أكلك'),
            t(
              'Use + for each portion. A shared dish is divided equally among the people who select it. Guests can change picks until you finalize.',
              'اضغط + لكل وحدة. الطبق المشترك بيتقسم بالتساوي بين اللي اختاروه. ممكن تعديل الاختيارات لحد تثبيت الحساب.',
            ),
          ],
          [
            'hand-coins',
            t('Settle up', 'حصّل الحساب'),
            t(
              'Open InstaPay after picking. Sofra sends the host your items and amount first. Shared dishes and equal fees are settled when the host finalizes. Only the host confirms receipt.',
              'افتح إنستاباي بعد الاختيار. سفرة بتسجل الأصناف والمبلغ عند المنظم الأول. الأطباق المشتركة والرسوم المتساوية بتتحسب بعد التثبيت. المنظم بيأكد الاستلام.',
            ),
          ],
        ]
          .map(
            ([i, a, b]) =>
              '<div><div class="well">' +
              icon(i, 22) +
              '</div><div><b>' +
              a +
              '</b><p>' +
              b +
              '</p></div></div>',
          )
          .join('') +
        '</div>' +
        button('demo', t('Try a sample bill', 'جرّب فاتورة مثال'), 'receipt-text', 'btn primary full'),
    );
  }
  function homePage() {
    document.title = t('Sofra · My bills', 'سفرة · فواتيري');
    main.innerHTML =
      '<div class="wrap home"><section class="hero"><div class="hero-copy"><h1>' +
      t('Split the bill<span>.</span>', 'نقسّم الحساب<span>؟</span>') +
      '</h1><p>' +
      t(
        'Scan the receipt, share a link and track who’s paid you back.',
        'صوّر الفاتورة وشارك الرابط وتابع مين دفع نصيبه.',
      ) +
      '</p><div class="actions">' +
      button('scanNew', t('Scan receipt', 'صوّر الفاتورة'), 'scan-line', 'btn primary big') +
      button('manual', t('Enter manually', 'إدخال يدوي'), 'pen-line', 'btn light big') +
      '</div></div><img class="drawing" src="/breakfast.svg" alt=""></section>' +
      inboxCard() +
      '<section class="shelf"><div class="section-head"><h2>' +
      t('My bills', 'فواتيري') +
      '</h2>' +
      (historyBills.length
        ? '<div class="actions filters">' +
          each(['all', 'open', 'collecting', 'settled'], (key) =>
            button(
              'filter',
              key === 'all' ? t('All', 'الكل') : titles()[key],
              '',
              'btn ' + (filter === key ? 'active' : ''),
              'data-key="' + key + '"',
            ),
          ) +
          '</div>'
        : '<span class="subtle with-icon">' +
          icon('history', 17) +
          (signed ? t('Private to you', 'خاص بك') : t('Try it first', 'جرّب الأول')) +
          '</span>') +
      '</div><div class="bill-list">' +
      (historyBills.length
        ? each(
            historyBills.filter((b) => filter === 'all' || b.status === filter),
            listBill,
          ) || '<p class="empty">' + t('No bills in this view.', 'لا توجد فواتير هنا.') + '</p>'
        : exampleCard()) +
      '</div></section>' +
      '<div class="foot">' +
      icon('shield-check', 17) +
      t('Only you see everyone’s payment status.', 'أنت بس اللي بتشوف حالة دفع كل شخص.') +
      '</div></div>';
  }
  function exampleCard() {
    return (
      '<button class="bill-card sample" data-do="demo"><span class="well yellow">' +
      icon('coffee', 28) +
      '</span><span class="list-copy"><span class="line"><b>' +
      t('Office breakfast', 'فطار المكتب') +
      '</b><span class="pill gold">' +
      t('Sample', 'مثال') +
      '</span></span><span class="subtle">' +
      t('Try picking items and tracking payments.', 'جرّب اختيار الأصناف ومتابعة المدفوعات.') +
      '</span></span><span class="push avatars">' +
      each(names, (name, color) => avatar({ name, color })) +
      '</span><span class="sample-action">' +
      t('Try demo', 'جرّب') +
      icon('chevron-right', 19) +
      '</span></button>'
    );
  }
  function listBill(b) {
    return (
      '<button class="bill-card" data-do="open" data-key="' +
      b.code +
      '"><span class="well ' +
      (b.status === 'settled' ? '' : 'yellow') +
      '">' +
      icon(b.status === 'settled' ? 'circle-check' : 'receipt-text', 26) +
      '</span><span class="list-copy"><span class="line"><b>' +
      named(b.title) +
      '</b><span class="pill ' +
      b.status +
      '">' +
      titles()[b.status] +
      '</span></span><span class="subtle">' +
      dateLabel(b.created) +
      ' · ' +
      (b.owner ? t('You hosted', 'أنت المنظم') : t('By ', 'تنظيم ') + named(b.host)) +
      ' · ' +
      b.count +
      t(b.count === 1 ? ' person' : ' people', ' أفراد') +
      (b.status !== 'open'
        ? '<span class="bill-progress">' +
          b.paidCount +
          ' / ' +
          b.owingCount +
          t(' paid · ', ' دفعوا · ') +
          amt(b.outstanding) +
          t(' left', ' متبقي') +
          '</span>'
        : b.owner && b.received
          ? '<span class="bill-progress">' + t('Received ', 'تم استلام ') + amt(b.received) + '</span>'
          : '') +
      '</span></span><span class="push avatars">' +
      each(b.people, avatar) +
      '</span><span class="tot-col">' +
      amt(b.owner ? b.total : b.mine) +
      '<small>' +
      (b.owner ? t('Bill total', 'الإجمالي') : t('Your share', 'نصيبك')) +
      '</small></span>' +
      icon('chevron-right', 18) +
      '</button>'
    );
  }
  let lastError = '';
  function failure() {
    main.innerHTML =
      '<section class="box narrow"><div class="well yellow">' +
      icon('circle-alert', 26) +
      '</div><h2>' +
      t('Unable to open Sofra', 'تعذّر فتح سفرة') +
      '</h2><p>' +
      translated(lastError) +
      (lastError === 'access' ? signIn('btn primary full') : '') +
      '</p><div class="actions">' +
      button('retry', t('Try again', 'حاول تاني'), 'refresh-cw', 'btn primary') +
      button('home', t('My bills', 'فواتيري'), 'receipt-text', 'btn light') +
      '</div></section>';
  }
  function clearReceipt() {
    if (receiptPhoto) {
      URL.revokeObjectURL(receiptPhoto);
      receiptPhoto = '';
    }
  }
  function openRoom(r) {
    clearReceipt();
    room = r;
    current = 'room';
    if (!r.invite && !byId(activeId)) activeId = r.me;
    if (room.locked) activeId = r.me;
    render();
  }
  function gotoPath(path, replace = false) {
    history[replace ? 'replaceState' : 'pushState']({}, '', path);
  }
  async function route() {
    clearReceipt();
    const id = ++epoch;
    close();
    window.scrollTo(0, 0);
    demo = null;
    activeId = null;
    offline = false;
    filter = 'all';
    current = 'loading';
    render();
    payFilter = 'all';
    const match = location.hash.match(/^#b=([a-f0-9]{32})(?:[.]([a-f0-9]{32}))?$/);
    const code = match?.[1];
    invite = match?.[2] || '';
    try {
      if (location.hash.startsWith('#b=') && !match) throw Error('missing');
      if (invite) {
        const key = 'guest-' + code;
        device = safeStorage.get(key);
        if (!device || !/^[0-9a-f]{32}$/.test(device)) {
          device = Array.from(crypto.getRandomValues(new Uint8Array(16)), (v) =>
            v.toString(16).padStart(2, '0'),
          ).join('');
          safeStorage.set(key, device);
        }
      } else {
        const h = await request('/api/home');
        if (id !== epoch) return;
        historyBills = h.bills;
        cloudEnabled = !!h.cloud;
        inbox = h.inbox || null;
        signed = h.signed;
        login = h.login || '';
        logout = h.logout || '';
        if (!signed && code) throw Error('access');
      }
      if (code) {
        const r = await request('/api/bills/' + code);
        if (id !== epoch) return;
        openRoom(r);
      } else {
        current = 'home';
        render();
        if (location.hash.startsWith('#receipt=')) {
          const data = SofraImport.decodeHash(location.hash, C);
          gotoPath('/', true);
          adoptReceipt(data, 'chat');
          return;
        }
        if (location.hash.startsWith('#review=')) {
          const key = location.hash.slice(8);
          gotoPath('/', true);
          if (!signed) {
            modal(
              t('Private receipt draft', 'مسودة خاصة'),
              '<p>' +
                t(
                  'Sign in with the same ChatGPT account to see your draft on the home page.',
                  'سجّل بنفس حساب ChatGPT عشان تشوف المسودة في الصفحة الرئيسية.',
                ) +
                '</p>' +
                signIn('btn primary full'),
            );
          } else if (inbox?.code === key) adoptReceipt(inbox.receipt, 'chat', key);
          else
            notify(
              t(
                'Draft unavailable. Check the host account or send a fresh draft.',
                'المسودة مش موجودة. راجع حساب المنظم أو ابعت مسودة جديدة.',
              ),
              true,
            );
          return;
        }
        if (signed && !code) {
          try {
            const saved = sessionStorage.getItem('sofra:resume');
            if (saved) {
              sessionStorage.removeItem('sofra:resume');
              const resume = JSON.parse(saved);
              if (resume.until > Date.now()) {
                startEditor();
                draft = resume.draft;
                editor();
              }
            }
          } catch {}
        }
      }
    } catch (e) {
      if (id === epoch) {
        lastError = e.message;
        current = 'failed';
        render();
      }
    }
  }
  function startDemo(data) {
    epoch++;
    close();
    activeId = 0;
    offline = false;
    if (data) {
      demo = C.create('DEMO000001', data, 'demo');
      demo.pay = '';
    } else {
      const items = [
        [t('Foul sandwich', 'ساندوتش فول'), 3, 9000],
        [t('Taameya sandwich', 'ساندوتش طعمية'), 4, 10000],
        [t('Cheese omelette', 'أومليت بالجبنة'), 2, 10000],
        [t('Mint tea', 'شاي بالنعناع'), 4, 6000],
        [t('Fries to share', 'بطاطس للمشاركة'), 1, 4400, true],
      ].map(([name, qty, amount, shared]) => ({ name, qty, amount, shared }));
      demo = C.create(
        'DEMO000001',
        {
          name: names[0],
          title: t('Office breakfast', 'فطار المكتب'),
          items,
          fees: { delivery: 2800, service: 0, tax: 5600, discount: 0 },
          mode: 'equal',
        },
        'demo',
      );
      names.slice(1).forEach((name) => C.act(demo, 0, { action: 'add', name }));
      [
        [0, 0, 0, 0, 0],
        [1, 0, 1, 1, 1],
        [1, 2, 0, 1, 0],
        [0, 1, 1, 1, 1],
      ].forEach((counts, i) => {
        demo.people[i].counts = counts;
        demo.people[i].ready = i > 0;
      });
    }
    openRoom(C.project(demo, 0));
    window.scrollTo(0, 0);
  }
  // Receipt review. Monetary inputs are strings only while editing.
  const newItem = () => ({ name: '', qty: '1', amount: '', shared: false, key: null });
  const itemOf = (it, key) => ({ ...it, qty: String(it.qty), key, amount: nstr(it.amount) });
  const moneyBox = (key, val, aria = '') =>
    '<div class="amount-input">' +
    inp(key, val, '0.00', 'inputmode="decimal" maxlength="12" aria-label="' + esc(aria || key) + '"') +
    '</div>';
  const helpSplit = () =>
    t(
      'A shared line is divided equally among everyone who picks it.',
      'الصنف المشترك بيتقسم بالتساوي على كل اللي اختاروه.',
    );
  function startEditor(edit = false) {
    epoch++;
    const b = edit ? room : null;
    draft = {
      edit,
      rev: b?.rev,
      edition: b?.edition,
      title: b?.title ?? t('Office lunch', 'غدا المكتب'),
      name: b?.people[0].name ?? safeStorage.get('name') ?? '',
      pay: b?.pay ?? safeStorage.get('pay') ?? '',
      remember: !!safeStorage.get('name'),
      names: '',
      items: b ? b.items.map(itemOf) : [newItem()],
      mode: b?.mode || 'equal',
      expected: '',
      scanned: false,
      checked: false,
      fees: Object.fromEntries(C.feeKeys.map((k) => [k, b?.fees[k] ? nstr(b.fees[k]) : ''])),
    };
    current = 'create';
    render();
    window.scrollTo(0, 0);
  }
  function unitPrice(it) {
    const q = Number(C.digits(it.qty)),
      total = C.money(it.amount);
    if (!Number.isInteger(q) || q < 1 || total === null) return '';
    const whole = total % q === 0;
    return (
      (whole ? '' : '≈ ') +
      amt(Math.round(total / q)) +
      t(' each', ' للوحدة') +
      ' · ' +
      q +
      ' × ' +
      price(Math.round(total / q)) +
      (whole ? ' = ' : ' ≈ ') +
      price(total)
    );
  }
  function itemRow(it, i) {
    const shared = t('Share this line between multiple people', 'تقسيم الصنف على أكتر من شخص');
    return (
      '<div class="item-row' +
      (it.shared ? ' shared' : '') +
      '" data-index="' +
      i +
      '">' +
      inp(
        'items.' + i + '.name',
        it.name,
        t('Item name', 'اسم الصنف'),
        'aria-label="' + t('Item', 'صنف') + ' ' + (i + 1) + '" maxlength="90"',
      ) +
      '<span class="mobile-input-labels"><span>' +
      t('Qty', 'العدد') +
      '</span><span>' +
      t('Line total', 'إجمالي السطر') +
      '</span></span>' +
      inp(
        'items.' + i + '.qty',
        it.qty,
        '1',
        'aria-label="' + t('Quantity', 'الكمية') + ' ' + (i + 1) + '" inputmode="numeric" maxlength="3"',
      ) +
      moneyBox('items.' + i + '.amount', it.amount, t('Line total', 'إجمالي السطر') + ' ' + (i + 1)) +
      tool(
        'shareItem',
        shared,
        'users',
        'data-i="' + i + '" aria-pressed="' + it.shared + '"',
        'tool split-tool' + (it.shared ? ' selected' : ''),
      ) +
      tool('removeItem', t('Remove item', 'حذف الصنف'), 'trash-2', 'data-i="' + i + '"', 'tool remove') +
      (it.review
        ? '<div class="line-warning">' +
          icon('circle-alert', 15) +
          (it.unitCheck !== null && it.unitCheck !== undefined
            ? t('Verify printed unit price ', 'راجع سعر الوحدة المطبوع ') + amt(it.unitCheck)
            : t('Check this row against the receipt', 'راجع السطر ده مع الفاتورة')) +
          '</div>'
        : '') +
      '<small class="unit-label" dir="auto">' +
      unitPrice(it) +
      '</small>' +
      (it.shared
        ? '<small class="shared-label">' + icon('users', 15) + t('Shared dish', 'طبق مشترك') + '</small>'
        : '') +
      '</div>'
    );
  }
  function editor() {
    const e = draft.edit;
    const title = e ? t('Edit bill', 'عدّل الفاتورة') : t('New bill', 'فاتورة جديدة');
    document.title = title + ' · Sofra';
    main.innerHTML =
      '<div class="wrap subpage"><div class="page-top"><div class="actions">' +
      tool('back', t('Back', 'رجوع'), 'chevron-left', '', 'tool framed') +
      '<h1>' +
      title +
      '</h1></div><div class="actions">' +
      button('scan', t('Scan receipt', 'صوّر الفاتورة'), 'scan-line', 'btn light') +
      button('paste', t('Paste text', 'الصق نص'), 'clipboard-paste', 'btn light') +
      '</div></div>' +
      '<div class="layout"><div class="stack"><section class="box fields ' +
      (e ? 'one' : '') +
      '">' +
      field(t('Bill name', 'اسم الفاتورة'), inp('title', draft.title, '', 'maxlength="70"')) +
      (e
        ? ''
        : field(
            t('Your name', 'اسمك'),
            inp('name', draft.name, t('e.g. Omar', 'مثلاً عمر'), 'maxlength="36" autocomplete="given-name"'),
          )) +
      '</section>' +
      receiptBanner() +
      (draft.scanned && receiptPhoto
        ? '<details class="box photo scan-proof"><summary>' +
          t('Compare with receipt', 'قارن بالصورة الأصلية') +
          '</summary><img class="thumbnail" src="' +
          esc(receiptPhoto) +
          '" alt=""></details>'
        : '') +
      '<section class="box" id="items"><div class="section-head"><h2>' +
      t('Order items', 'الأصناف') +
      '</h2><span class="currency">EGP</span></div><p class="description">' +
      t(
        'Use the full price for each line. Tap the people icon for a shared dish.',
        'اكتب إجمالي سعر كل سطر. اضغط على علامة الأشخاص للصنف المشترك.',
      ) +
      '</p>' +
      '<div class="item-header"><span>' +
      t('Item', 'الصنف') +
      '</span><span>' +
      t('Qty', 'العدد') +
      '</span><span>' +
      t('Line total', 'الإجمالي') +
      '</span><span>' +
      icon('users', 16) +
      '</span></div>' +
      '<div id="itemRows">' +
      each(draft.items, itemRow) +
      '</div>' +
      button('addItem', t('Add item', 'إضافة صنف'), 'plus', 'btn dashed full') +
      '</section>' +
      '<section class="box"><h2>' +
      t('Extra charges', 'المصاريف الإضافية') +
      '</h2><div class="fees">' +
      each(C.feeKeys, (k) => field(fees()[k], moneyBox('fees.' + k, draft.fees[k], fees()[k]))) +
      '</div>' +
      '<div class="charge-mode"><b>' +
      t('Split fees', 'تقسيم الرسوم') +
      '</b><div class="switch">' +
      each(['equal', 'cost'], (k) =>
        button(
          'mode',
          k === 'equal' ? t('Equally', 'بالتساوي') : t('By food cost', 'حسب الطلب'),
          '',
          'btn ' + (draft.mode === k ? 'active' : ''),
          'data-key="' + k + '" aria-pressed="' + (draft.mode === k) + '"',
        ),
      ) +
      '</div></div><small class="mode-info">' +
      t(
        'Only people who pick food share fees. Discounts always follow food cost.',
        'المصاريف على اللي اختاروا أكل بس. الخصم دايمًا حسب قيمة الطلب.',
      ) +
      '</small></section></div>' +
      '<aside class="box summary sticky"><h2>' +
      t('Bill summary', 'ملخص الفاتورة') +
      '</h2><div id="totals"></div>' +
      (draft.scanned
        ? '<div class="receipt-proof">' +
          proofFields() +
          '<label class="check"><input type="checkbox" data-field="checked" ' +
          (draft.checked ? 'checked' : '') +
          '><span>' +
          t('I checked the items, quantities and prices.', 'راجعت الأصناف والكميات والأسعار.') +
          '</span></label></div>'
        : '') +
      (!demo
        ? '<div class="pay-field">' +
          field(
            'InstaPay <span class="optional">' + t('Optional', 'اختياري') + '</span>',
            inp(
              'pay',
              draft.pay,
              t('Address or payment link', 'عنوان أو رابط الدفع'),
              'maxlength="450" autocomplete="off" autocorrect="off" spellcheck="false"',
            ),
            t(
              'Paste your personal ipn.eg link for one-tap access, or your @instapay address. Leave blank for cash.',
              'الصق رابط الدفع الشخصي من ipn.eg لفتح إنستاباي مباشرة أو عنوانك المنتهي بـ ‎@instapay. سيبه فاضي للكاش.',
            ),
          ) +
          (!e
            ? '<label class="check"><input data-field="remember" type="checkbox" ' +
              (draft.remember ? 'checked' : '') +
              '>' +
              t('Remember my details here', 'احفظ بياناتي على الجهاز') +
              '</label>'
            : '') +
          '</div>'
        : '') +
      (!e
        ? '<div class="names-field">' +
          field(
            t('Personal links', 'روابط شخصية') +
              ' <span class="optional">' +
              t('Optional', 'اختياري') +
              '</span>',
            '<textarea dir="auto" rows="2" data-field="names" maxlength="3600" placeholder="' +
              t('Mariam, Ahmed, Omar', 'مريم، أحمد، عمر') +
              '">' +
              esc(draft.names) +
              '</textarea>',
            t(
              'Add coworkers’ names, separated by commas or new lines. Each gets a link that skips name entry.',
              'اكتب أسماء الزملاء وافصل بينهم بفواصل أو أسطر. كل واحد هياخد رابط يفتح باسمه.',
            ),
          ) +
          '</div>'
        : '') +
      '<div class="error" role="alert"></div>' +
      button(
        'save',
        e ? t('Save changes', 'حفظ التعديلات') : t('Create bill', 'إنشاء فاتورة'),
        e ? 'check' : 'plus',
        'btn primary big full',
      ) +
      '<small class="center">' +
      (e
        ? t('Selections stay linked to the same items.', 'الاختيارات هتفضل مرتبطة بنفس الأصناف.')
        : t('You’ll get a link and QR code to share.', 'هتاخد رابط وكود QR للمشاركة.')) +
      '</small></aside></div></div>';
    sumDraft();
  }
  function sumDraft() {
    document.querySelectorAll('.item-row .unit-label').forEach((el, i) => {
      el.innerHTML = unitPrice(draft.items[i]);
    });
    const food = draft.items.reduce((a, it) => a + (C.money(it.amount) || 0), 0);
    const x = Object.fromEntries(C.feeKeys.map((k) => [k, C.money(draft.fees[k]) || 0]));
    const total = food + x.delivery + x.service + x.tax - x.discount,
      expected = C.money(draft.expected);
    $('#totals').innerHTML =
      row(t('Food subtotal', 'قيمة الأكل'), price(food)) +
      each(C.feeKeys, (k) => (x[k] ? row(fees()[k], price(k === 'discount' ? -x[k] : x[k])) : '')) +
      row(t('Total', 'الإجمالي'), amt(total), 'grand') +
      (draft.scanned
        ? checkProof(food, total).label
        : expected !== null
          ? '<div class="note ' +
            (expected !== total ? 'warning' : '') +
            '">' +
            icon(expected !== total ? 'circle-alert' : 'check', 18) +
            '<span>' +
            (expected !== total
              ? t('Scanned total is ', 'الإجمالي المقروء ') +
                amt(expected) +
                t('. Check the difference of ', '. راجع فرق ') +
                amt(Math.abs(total - expected)) +
                '.'
              : t('The amounts add up to the receipt total.', 'مجموع الأصناف والرسوم مطابق للفاتورة.')) +
            '</span></div>'
          : draft.scanned
            ? '<div class="note warning">' +
              t('Enter the printed total to check the split.', 'اكتب الإجمالي المطبوع لمراجعة الحساب.') +
              '</div>'
            : '');
    if (draft.scanned) {
      const allowed = SofraImport.checks(draft, food, total, C).ok;
      const submit = $('#main [data-do=save]');
      if (submit) {
        submit.disabled = !allowed;
        submit.title = allowed
          ? ''
          : t('Match the receipt total and check your items first.', 'طابق الإجمالي وراجع الأصناف الأول.');
      }
    }
  }
  function invalidateReview() {
    if (!draft?.scanned) return;
    draft.checked = false;
    const box = $('input[data-field=checked]');
    if (box) box.checked = false;
  }
  function fromDraft() {
    const valid = draft.items.filter((x) => x.name.trim() || x.amount !== '');
    return {
      name: draft.name,
      names: draft.names
        .split(/[,،\n]+/)
        .map((x) => x.trim())
        .filter(Boolean),
      title: draft.title,
      pay: draft.pay,
      mode: draft.mode,
      items: valid.map((x) => ({
        name: x.name,
        shared: x.shared,
        key: x.key,
        qty: Number(C.digits(x.qty)),
        amount: C.money(x.amount),
      })),
      fees: Object.fromEntries(C.feeKeys.map((k) => [k, draft.fees[k].trim() ? C.money(draft.fees[k]) : 0])),
    };
  }
  async function saveBill(sure = false) {
    const data = fromDraft();
    const cfg = C.config(data);
    if (!draft.edit) C.need(C.clean(data.name), 'name');
    const expected = C.money(draft.expected),
      total =
        cfg.items.reduce((n, x) => n + x.amount, 0) +
        cfg.fees.delivery +
        cfg.fees.service +
        cfg.fees.tax -
        cfg.fees.discount;
    if (draft.scanned)
      C.need(
        SofraImport.checks(
          draft,
          cfg.items.reduce((s, it) => s + it.amount, 0),
          total,
          C,
        ).ok,
        'reviewReceipt',
      );
    if (!sure && expected !== null && expected !== total) {
      modal(
        t('Totals differ', 'الإجمالي مختلف'),
        '<p>' +
          t('Receipt reader', 'قراءة الفاتورة') +
          ' ' +
          amt(expected) +
          '<br>' +
          t('Your edited bill', 'إجماليك بعد المراجعة') +
          ' ' +
          amt(total) +
          '</p>' +
          button('close', t('Review items', 'راجع الأصناف'), 'pen-line', 'btn light full') +
          button(
            'acceptTotal',
            t('Use edited total', 'استخدم الإجمالي المعدّل'),
            'check',
            'btn primary full',
          ),
      );
      return;
    }
    close();
    if (draft.edit) {
      const r = await post({ action: 'edit', bill: data, rev: draft.rev });
      if (!r) return;
      openRoom(r);
      window.scrollTo(0, 0);
      notify(t('Bill updated', 'تم التعديل'));
      return;
    }
    if (!signed) {
      let stored = false;
      try {
        sessionStorage.setItem('sofra:resume', JSON.stringify({ until: Date.now() + 900000, draft }));
        stored = true;
      } catch {}
      modal(
        t('Sign in to host', 'سجّل الدخول كمنظم'),
        '<p>' +
          t(
            'Only the host signs in to save bills and confirm payments.',
            'المنظم بس بيسجّل دخوله لحفظ الفواتير وتأكيد المدفوعات.',
          ) +
          '</p>' +
          (stored
            ? ''
            : '<p>' +
              t(
                'Save a copy of your items first. This browser can’t keep a draft.',
                'احتفظ بنسخة من الطلب. المتصفح مش قادر يحفظ المسودة.',
              ) +
              '</p>') +
          signIn('btn primary full'),
      );
      return;
    }
    const r = await request('/api/bills', data);
    if (draft.importCode) {
      const code = draft.importCode;
      request('/api/dismiss', { code }).catch(() => {});
      if (inbox?.code === code) inbox = null;
    }
    safeStorage.set('name', draft.remember ? data.name : '');
    safeStorage.set('pay', draft.remember ? cfg.pay : '');
    gotoPath('/#b=' + r.code);
    demo = null;
    activeId = 0;
    openRoom(r);
    window.scrollTo(0, 0);
    inviteModal();
  }
  const sampleText = () =>
    t(
      '2 x Foul sandwich 60.00\n3 x Taameya 75.00\n1 x Cheese omelette 50.00\n2 x Tea 30.00\nDelivery 25.00\nVAT 30.00\nTotal 270.00',
      '٢ × ساندوتش فول ٦٠\n٣ × طعمية ٧٥\n١ × أومليت بالجبنة ٥٠\n٢ × شاي ٣٠\nتوصيل ٢٥\nضريبة ٣٠\nالإجمالي ٢٧٠',
    );
  function textReview(text = '', photo = false, raw = '') {
    const d = C.parseReceipt(text);
    const canCompare = photo && scanReport?.other && scanReport.other.text !== text;
    modal(
      photo ? t('Check the scan', 'راجع القراءة') : t('Paste your order', 'الصق الطلب'),
      (photo
        ? '<div class="scan-intro">' +
          icon('scan-line', 22) +
          '<span>' +
          t(
            'On-device reading · Check highlighted lines before sharing.',
            'قراءة على جهازك · راجع السطور المميزة قبل المشاركة.',
          ) +
          '</span></div>' +
          '<details class="photo"><summary>' +
          t('Compare with original photo', 'قارن بالصورة الأصلية') +
          '</summary><img class="thumbnail" src="' +
          esc(previewImage) +
          '" alt=""></details>'
        : '') +
        '<div id="previewRows"></div><div id="parsedHint" class="subtle"></div><div id="scanWarning" class="note warning" hidden></div><div id="missingLines"></div>' +
        (canCompare
          ? '<div class="alt-reading">' +
            button(
              'altReading',
              t('Compare other reading', 'جرّب القراءة التانية') +
                ' · ' +
                scanReport.other.d.items.length +
                t(' items', ' أصناف'),
              'refresh-cw',
              'btn simple full',
            ) +
            '</div>'
          : '') +
        (photo
          ? '<details class="fix-text" ' +
            (d.items.length ? '' : 'open') +
            '><summary>' +
            t('Edit recognized text', 'عدّل النص المقروء') +
            '</summary>'
          : '') +
        '<p>' +
        t(
          'Use one item per line with its line total last. You can edit every item on the next screen.',
          'كل صنف في سطر وإجمالي السطر في الآخر. تقدر تعدل أي صنف في الخطوة الجاية.',
        ) +
        '</p>' +
        '<textarea id="receiptText" rows="7" dir="auto" aria-label="' +
        t('Order text', 'نص الطلب') +
        '" placeholder="' +
        esc(sampleText()) +
        '">' +
        esc(text) +
        '</textarea>' +
        (raw && raw !== text
          ? '<details class="scan-raw"><summary>' +
            t('Original reading', 'القراءة الأصلية') +
            '</summary><pre dir="auto">' +
            esc(raw) +
            '</pre></details>'
          : '') +
        (photo ? '</details>' : '') +
        (photo
          ? '<div class="actions scan-actions"><select id="scanLang" aria-label="OCR"><option value="eng+ara">English + العربية</option><option value="ara+eng">العربية + English</option><option value="ara">العربية</option><option value="eng">English</option></select>' +
            button('rescan', t('Read again', 'اقرأ تاني'), 'scan-line', 'btn light') +
            tool('turnImage', t('Rotate photo 90°', 'تدوير الصورة ٩٠°'), 'rotate-ccw', '', 'tool framed') +
            '</div>'
          : button('fillText', t('Use sample text', 'جرّب نص مثال'), 'receipt-text', 'btn simple')) +
        '<div class="actions extra-top">' +
        button(
          'applyText',
          draft.items.some((i) => i.name || i.amount)
            ? t('Replace items & fees', 'استبدل الأصناف والمصاريف')
            : t('Review items', 'مراجعة الأصناف'),
          'check',
          'btn primary grow',
        ) +
        '</div>',
      'read-modal',
    );
    if ($('#scanLang')) $('#scanLang').value = scanType;
    parseHint();
  }
  function isFlag(d, i) {
    return (
      d.checks[i].risk ||
      !!(
        previewImage &&
        (scanReport?.rows.includes(i) || scanReport?.chosen.text !== $('#receiptText').value)
      )
    );
  }
  function parseHint() {
    const d = C.parseReceipt($('#receiptText').value),
      warn = $('#scanWarning');
    const risks = d.items.filter((_, i) => isFlag(d, i)).length;
    const messages = [];
    if (d.expected === null && previewImage)
      messages.push(
        t(
          'No total found. Enter the printed amount on the next screen.',
          'الإجمالي مش واضح. اكتبه في الخطوة الجاية.',
        ),
      );
    if (d.expected !== null && d.total !== d.expected)
      messages.push(
        t('Difference of EGP ', 'فيه فرق ') +
          plain(Math.abs(d.total - d.expected)) +
          t('. Correct the amounts before sharing.', ' جنيه. صحّح المبالغ قبل المشاركة.'),
      );
    if (d.subtotalMismatch)
      messages.push(
        t('Food subtotal differs from the printed subtotal.', 'مجموع الأصناف مختلف عن المجموع المطبوع.'),
      );
    if (scanReport?.disagree)
      messages.push(t('The readings disagree. Check the photo.', 'القراءتين مختلفين. راجع الصورة.'));
    if (risks)
      messages.push(
        risks + t(risks === 1 ? ' row needs a check.' : ' rows need a check.', ' سطر محتاج مراجعة.'),
      );
    warn.hidden = !messages.length;
    warn.textContent = messages.join(' ');
    $('#missingLines').innerHTML = d.skipped.length
      ? '<details class="scan-raw"><summary>' +
        d.skipped.length +
        t(' skipped lines', ' سطور لم تُحسب') +
        '</summary><pre dir="auto">' +
        esc(d.skipped.join('\n').replace(/\\n/g, '\n')) +
        '</pre></details>'
      : '';
    $('#previewRows').innerHTML = d.items.length
      ? '<div class="scan-table"><div class="scan-row"><b>' +
        t('Item', 'الصنف') +
        '</b><b>' +
        t('Qty', 'عدد') +
        '</b><b>' +
        t('Each', 'للوحدة') +
        '</b><b>' +
        t('Total', 'الإجمالي') +
        '</b></div>' +
        each(
          d.items,
          (it, i) =>
            '<div class="scan-row ' +
            (isFlag(d, i) ? 'check-line' : '') +
            '"><span>' +
            (isFlag(d, i) ? icon('circle-alert', 15) + ' ' : '') +
            named(it.name) +
            '</span><b>' +
            it.qty +
            '</b><span>' +
            (it.amount % it.qty ? '≈' : '') +
            price(Math.round(it.amount / it.qty)) +
            '</span>' +
            price(it.amount) +
            '</div>' +
            (d.checks[i].conflict
              ? '<small class="check-line">' +
                t('Printed unit price ', 'سعر الوحدة المطبوع ') +
                price(d.checks[i].printedUnit) +
                t(' does not match this line.', ' مش مطابق للإجمالي.') +
                '</small>'
              : ''),
        ) +
        '</div>' +
        '<div class="fee-checks">' +
        each(C.feeKeys, (k) =>
          d.fees[k] ? row(fees()[k], price(k === 'discount' ? -d.fees[k] : d.fees[k])) : '',
        ) +
        row(t('Calculated total', 'المجموع'), amt(d.total), 'grand') +
        (d.expected !== null ? row(t('Printed total', 'الإجمالي المطبوع'), amt(d.expected)) : '') +
        '</div>'
      : '';
    $('#parsedHint').textContent =
      d.items.length + t(' items', ' أصناف') + (d.matched ? t(' · Totals match', ' · الإجمالي مطابق') : '');
    $('#modal [data-do=applyText]').disabled = !d.items.length;
  }
  function useText() {
    const d = C.parseReceipt($('#receiptText').value);
    C.need(d.items.length, 'items');
    draft.scanned = !!previewImage;
    draft.source = draft.scanned ? 'device' : '';
    draft.importCode = '';
    draft.incomplete = d.expected === null;
    draft.expectedSubtotal = nstr(d.printedSubtotal);
    draft.requireSubtotal = d.printedSubtotal !== null;
    draft.requireTotal = d.expected !== null;
    const looksBroken =
      draft.scanned &&
      d.items.some((it) => it.amount >= 1000000 || /^[\d.,\s]+(?:EGP|LE)\W*$/i.test(it.name));
    draft.checked = false;
    draft.items = d.items.map((it, i) => ({
      ...itemOf(it, null),
      ...(looksBroken && (it.amount >= 1000000 || /^[\d.,\s]+(?:EGP|LE)\W*$/i.test(it.name))
        ? { amount: '' }
        : {}),
      review: looksBroken || isFlag(d, i),
      unitCheck: d.checks[i].printedUnit,
    }));
    draft.expected = nstr(d.expected);
    draft.fees = Object.fromEntries(C.feeKeys.map((k) => [k, nstr(d.fees[k]) || '']));
    clearReceipt();
    receiptPhoto = previewImage;
    previewImage = '';
    close();
    editor();
    window.scrollTo(0, 0);
    notify(
      t(
        'Check quantities, prices and charges before sharing.',
        'راجع الكميات والأسعار والرسوم قبل المشاركة.',
      ),
    );
  }
  let cloudEnabled = false,
    inbox = null,
    cloudRequest = null,
    photoMode = 'device';
  function inboxCard() {
    if (!signed || !inbox) return '';
    return (
      '<section class="box scan-inbox"><div><h2>' +
      t('Receipt from ChatGPT', 'فاتورة من ChatGPT') +
      '</h2><small>' +
      inbox.receipt.items.length +
      t(' items · Private draft · ', ' أصناف · مسودة خاصة · ') +
      timeLabel(inbox.created) +
      '</small></div><div class="actions">' +
      button('reviewInbox', t('Review draft', 'راجع المسودة'), 'receipt-text', 'btn primary') +
      button('discardAsk', t('Dismiss', 'إزالة'), '', 'btn simple') +
      '</div></section>'
    );
  }
  const promptText =
    'Read this Egyptian receipt visually. Keep all Arabic item names and quantities exactly as shown. Read each card separately. Count badges are quantities, not prices. Ignore loyalty point counts. Return only plain text with one line per item in the format quantity|name|line total in EGP. Then use separate lines for any printed amounts in the format Subtotal|value, Delivery|value, Service|value, Tax|value, Discount|positive value, Total|value. Never calculate a missing printed total. Only use digits and decimal points for numbers. Skip absent charges. No header, bullets or currency labels.';
  function scanMenu() {
    const description = cloudEnabled
      ? t(
          'Use the full photo to read Arabic and English receipts. Sofra sends it to OpenAI for this scan. API usage is billed to the host.',
          'اقرأ الفاتورة عربي أو إنجليزي. سفرة هتبعت الصورة إلى OpenAI للقراءة. تكلفة الاستخدام على المنظم.',
        )
      : t(
          'Connect Sofra in ChatGPT, attach your receipt there and ask “Send this receipt to Sofra.” Sign in here with the same account. You can also paste a result without connecting.',
          'اربط سفرة بـ ChatGPT، وابعت له صورة الفاتورة واطلب منه «ابعت الفاتورة لسفرة». سجّل هنا بنفس الحساب. تقدر كمان تلصق النتيجة من غير ربط.',
        );
    modal(
      t('Scan receipt', 'قراءة الفاتورة'),
      '<div class="ai-choice"><div class="ai-title">' +
        icon('scan-line', 24) +
        '<h3>' +
        (cloudEnabled
          ? t('AI photo scan', 'قراءة بالذكاء الاصطناعي')
          : t('Scan with ChatGPT', 'اقرأ مع ChatGPT')) +
        '</h3></div><p>' +
        description +
        '</p>' +
        (cloudEnabled
          ? button(
              'pickCloud',
              t('Choose photo for AI', 'اختار صورة للقراءة بالذكاء الاصطناعي'),
              'camera',
              'btn primary full',
            )
          : inbox
            ? button(
                'reviewInbox',
                t('Review ChatGPT draft', 'راجع مسودة ChatGPT'),
                'receipt-text',
                'btn primary full',
              )
            : signed
              ? button('checkInbox', t('Check for draft', 'تحقق من المسودة'), 'history', 'btn primary full')
              : signIn('btn primary full')) +
        button(
          'chatImport',
          t('Paste a ChatGPT result', 'الصق نتيجة ChatGPT'),
          'clipboard-paste',
          'btn light full',
        ) +
        '</div><div class="ai-choice device-choice"><h3>' +
        t('Scan on this phone', 'القراءة على الموبايل') +
        '</h3><p>' +
        t(
          'For simple printed receipts. Photos stay on your device. Use ChatGPT for screenshots with photos and quantity badges.',
          'للفواتير الورقية البسيطة. الصورة بتفضل على جهازك. استخدم ChatGPT للطلبات اللي فيها صور وأعداد.',
        ) +
        '</p>' +
        button('pickDevice', t('Choose photo', 'اختار صورة'), 'camera', 'btn light full') +
        '</div>',
    );
  }
  function chatImport() {
    modal(
      t('Paste ChatGPT result', 'الصق نتيجة ChatGPT'),
      '<p>' +
        t(
          'Copy the request below and send it to ChatGPT with your receipt. Paste the reply here.',
          'انسخ الطلب وابعته لـ ChatGPT مع الفاتورة. الصق الرد هنا.',
        ) +
        '</p>' +
        button('copyPrompt', t('Copy scan request', 'انسخ طلب القراءة'), 'copy', 'btn light full') +
        '<label class="field"><span>' +
        t('Item lines and charges', 'الأصناف والمصاريف') +
        '</span><textarea dir="auto" rows="8" maxlength="16000" id="chatText" placeholder="2|Tea|30&#10;1|Foul|25&#10;Subtotal|55&#10;Delivery|10&#10;Total|65"></textarea></label>' +
        button('useChat', t('Review receipt', 'راجع الفاتورة'), 'receipt-text', 'btn primary full'),
    );
  }
  function adoptReceipt(d, source, code = '') {
    const photo = previewImage;
    previewImage = '';
    close();
    if (current !== 'create') startEditor();
    clearReceipt();
    receiptPhoto = photo;
    draft.items = d.items.map((it) => ({
      ...itemOf({ name: it.name, qty: it.qty || '', amount: it.amount, shared: false }, null),
      review: it.review,
      unitCheck: it.unit ?? null,
    }));
    for (const k of C.feeKeys) draft.fees[k] = nstr(d.fees[k]) || '';
    draft.scanned = true;
    draft.source = source;
    draft.importCode = code;
    draft.incomplete = d.incomplete;
    draft.expectedSubtotal = nstr(d.printedSubtotal);
    draft.expected = nstr(d.expected);
    draft.requireSubtotal = d.printedSubtotal != null;
    draft.requireTotal = d.expected != null;
    draft.checked = false;
    editor();
    window.scrollTo(0, 0);
  }
  function receiptBanner() {
    if (!draft.scanned) return '';
    const title =
      draft.source === 'device'
        ? t('On-device scan', 'قراءة على الجهاز')
        : draft.source === 'cloud'
          ? t('AI scan', 'قراءة بالذكاء الاصطناعي')
          : t('Imported receipt', 'الفاتورة المستوردة');
    return (
      '<section class="box receipt-head"><div class="ai-title">' +
      icon('receipt-text', 23) +
      '<h3>' +
      title +
      ' · ' +
      draft.items.length +
      t(' items', ' صنف') +
      '</h3></div><div id="checkAmounts"></div><small>' +
      t(
        'Review the names, quantities and charges before sharing.',
        'راجع الأسماء والكميات والمصاريف قبل المشاركة.',
      ) +
      '</small></section>'
    );
  }
  function proofFields() {
    const showSub = draft.requireSubtotal || !draft.requireTotal;
    return (
      (showSub
        ? field(
            t('Printed food subtotal', 'مجموع الأكل المطبوع'),
            moneyBox(
              'expectedSubtotal',
              draft.expectedSubtotal || '',
              t('Printed food subtotal', 'مجموع الأكل المطبوع'),
            ),
          )
        : '') +
      field(
        t('Printed final total', 'الإجمالي النهائي المطبوع') +
          (draft.requireTotal ? '' : t(' (if shown)', ' (لو موجود)')),
        moneyBox('expected', draft.expected, t('Printed final total', 'الإجمالي النهائي المطبوع')),
        t(
          'Check against the original. If the final total is cut off, verify the subtotal and all charges.',
          'قارن بالأصل. لو الإجمالي مش ظاهر، راجع مجموع الأكل وكل المصاريف.',
        ),
      )
    );
  }
  function checkProof(food, total) {
    const state = SofraImport.checks(draft, food, total, C);
    const sub = C.money(draft.expectedSubtotal || '');
    const missing = state.mismatchSub || state.mismatchTotal || !state.source || !state.complete;
    const msg = state.mismatchSub
      ? t(
          'Check the food subtotal. The item prices must add up to the printed subtotal.',
          'مجموع أسعار الأصناف لازم يطابق مجموع الأكل المطبوع.',
        )
      : state.mismatchTotal
        ? t(
            'The final total differs. Check the prices, fees and discount.',
            'الإجمالي مختلف. راجع الأسعار والرسوم والخصم.',
          )
        : !state.source
          ? t(
              'Enter a printed subtotal or final total to verify this scan.',
              'اكتب مجموع الأكل أو الإجمالي المطبوع للتأكد من القراءة.',
            )
          : !state.complete
            ? t('Fill in the missing quantities and prices.', 'كمّل الكميات والأسعار الناقصة.')
            : sub !== null
              ? t('Food subtotal matches', 'مجموع الأكل مطابق')
              : t('Final total matches', 'الإجمالي مطابق');
    const label =
      '<div class="note ' +
      (missing ? 'warning' : '') +
      '">' +
      icon(missing ? 'circle-alert' : 'circle-check', 18) +
      '<span>' +
      msg +
      (!missing ? ' · ' + amt(sub !== null ? food : total) : '') +
      '</span></div>';
    const cropped =
      !draft.expected || draft.incomplete
        ? '<small class="partial-warning">' +
          t(
            'Check for any cut-off charges. The total below is calculated from these lines.',
            'راجع أي مصاريف مش ظاهرة. الإجمالي محسوب من السطور دي.',
          ) +
          '</small>'
        : '';
    if ($('#checkAmounts'))
      $('#checkAmounts').innerHTML =
        label + row(t('Calculated total', 'الإجمالي المحسوب'), amt(total)) + cropped;
    return { label, allowed: state.ok };
  }
  async function scanOnline() {
    const token = ++scanJob;
    cloudRequest = new AbortController();
    const controller = cloudRequest;
    const timeout = setTimeout(() => controller.abort(), 65000);
    modal(
      t('Reading with AI', 'جاري قراءة الفاتورة'),
      '<img class="thumbnail" alt="" src="' +
        previewImage +
        '"><progress></progress><p>' +
        t(
          'Reading item cards, quantities and prices. Keep this window open.',
          'بنقرأ الأصناف والكميات والأسعار. خلي الصفحة مفتوحة.',
        ) +
        '</p>' +
        button('close', t('Cancel', 'إلغاء'), 'x', 'btn light full'),
    );
    try {
      const image = new Image();
      image.src = previewImage;
      await image.decode();
      const canvas = document.createElement('canvas');
      const scale = Math.min(
        1,
        3200 / Math.max(image.width, image.height),
        Math.sqrt(5000000 / (image.width * image.height)),
      );
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      const photo = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.94));
      if (token !== scanJob) return;
      if (!photo || photo.size > 4194304) throw Error('scanLarge');
      const r = await fetch('/api/scan', {
        method: 'POST',
        headers: { 'X-Sofra': '1', 'Content-Type': 'image/jpeg' },
        body: photo,
        cache: 'no-store',
        signal: controller.signal,
      });
      const d = await r.json();
      if (!r.ok) throw Error(d.error);
      if (token !== scanJob) return;
      adoptReceipt(d, 'cloud');
    } catch (e) {
      if (token !== scanJob) return;
      const msg =
        e.message === 'scanLimit'
          ? t(
              'Please wait before trying again. The limit is 20 requests per day.',
              'استنى قبل المحاولة. الحد ٢٠ طلب في اليوم.',
            )
          : e.message === 'scanLarge'
            ? t('Crop the image to the receipt and try again.', 'قص الصورة على الفاتورة وجرب تاني.')
            : t(
                'No usable AI result. Try a clearer photo or paste a ChatGPT result.',
                'القراءة ما نجحتش. جرب صورة أوضح أو الصق النتيجة من ChatGPT.',
              );
      modal(
        t('Could not scan', 'تعذرت القراءة'),
        '<p>' +
          msg +
          '</p>' +
          button('scan', t('Scan options', 'خيارات القراءة'), 'scan-line', 'btn primary full'),
      );
    } finally {
      clearTimeout(timeout);
      if (cloudRequest === controller) cloudRequest = null;
    }
  }
  function choosePhoto() {
    $('#upload').value = '';
    $('#upload').click();
  }
  async function readPhoto() {
    const job = ++scanJob;
    let worker, timeout;
    modal(
      t('Reading receipt', 'جارٍ قراءة الفاتورة'),
      '<img class="thumbnail" src="' +
        previewImage +
        '" alt=""><progress id="progress" max="100" value="3"></progress><div id="scanStage" class="center"></div><p>' +
        t(
          'Processing on this device. The photo stays in your browser.',
          'القراءة على جهازك. الصورة بتفضل في المتصفح.',
        ) +
        '</p>' +
        button('close', t('Cancel', 'إلغاء'), 'x', 'btn light full'),
    );
    try {
      const img = new Image();
      img.src = previewImage;
      await img.decode();
      const cvs = SofraReader.prepare(img, turns);
      let pass = -1;
      if (!window.Tesseract)
        await new Promise((resolve, reject) => {
          const s = document.createElement('script');
          s.src = '/lib/ocr/tesseract.min.js';
          s.onload = resolve;
          s.onerror = reject;
          document.head.appendChild(s);
        });
      if (job !== scanJob) return;
      const base = location.origin + '/lib/ocr/';
      const work = (async () => {
        worker = await Tesseract.createWorker(scanType, 1, {
          workerPath: base + 'worker.min.js',
          corePath: base + 'tesseract-core-lstm.wasm.js',
          langPath: base.slice(0, -1),
          workerBlobURL: false,
          cacheMethod: 'none',
          logger: (msg) => {
            if ($('#progress') && job === scanJob) {
              const amount =
                pass < 0 ? 10 : 15 + pass * 28 + (msg.status === 'recognizing text' ? msg.progress * 28 : 0);
              $('#progress').value = Math.max($('#progress').value, amount);
            }
          },
        });
        if (job !== scanJob) {
          worker.terminate();
          return null;
        }
        activeScanner = worker;
        return SofraReader.recognize(worker, cvs, {
          parse: C.parseReceipt,
          active: () => job === scanJob,
          update: (n) => {
            pass = n;
            const label = $('#scanStage');
            if (label)
              label.textContent = [
                t('Reading items and prices', 'قراءة الأصناف والأسعار'),
                t('Checking a contrast-enhanced copy', 'مراجعة نسخة أوضح'),
                t('Checking column layout', 'مراجعة ترتيب الأعمدة'),
              ][n];
          },
          improve: async (image, text) => {
            await document.fonts.load('400 70px Ar', '١٢٣');
            await document.fonts.load('650 70px Ar', '١٢٣');
            return SofraColumns.improve(image, text, (w, h) => {
              const x = document.createElement('canvas');
              x.width = w;
              x.height = h;
              return x;
            });
          },
        });
      })();
      const result = await Promise.race([
        work,
        new Promise((_, reject) => {
          timeout = setTimeout(() => reject(Error('timeout')), 100000);
        }),
      ]);
      if (job === scanJob && result) {
        scanReport = result;
        textReview(result.chosen.text, true, result.chosen.raw);
      }
    } catch {
      if (job === scanJob) {
        scanReport = null;
        textReview('', true);
        $('#modal .error').textContent = t(
          'Could not read this photo. Try a clear, tightly cropped image or enter the lines manually.',
          'تعذّرت قراءة الصورة. جرّب صورة واضحة مقصوصة على الفاتورة أو اكتب الأصناف يدويًا.',
        );
      }
    } finally {
      clearTimeout(timeout);
      if (worker && worker === activeScanner) {
        activeScanner = null;
        worker.terminate().catch(() => {});
      }
    }
  }
  $('#upload').onchange = (e) => {
    const f = e.target.files[0];
    if (!f) return;
    if (!/^image\//.test(f.type) || f.size > 25 * 1024 * 1024)
      return notify(t('Choose an image under 25 MB.', 'اختر صورة أقل من ٢٥ ميجا.'), true);
    if (current !== 'create') startEditor();
    close();
    previewImage = URL.createObjectURL(f);
    turns = 0;
    scanReport = null;
    scanType = ar ? 'ara+eng' : 'eng+ara';
    if (photoMode === 'cloud') scanOnline();
    else readPhoto();
  };
  // Bill invitation, live selection and settlement.
  function personForm(join) {
    return (
      field(
        join ? t('Your name', 'اسمك') : t('Colleague’s name', 'اسم الزميل'),
        '<input id="newName" dir="auto" maxlength="36" autocomplete="off" placeholder="' +
          t('e.g. Mariam', 'مثلاً مريم') +
          '" ' +
          (!join ? 'autofocus' : '') +
          '>',
      ) +
      button(
        join ? 'join' : 'addPerson',
        join ? t('Join & pick items', 'انضم واختار أكلك') : t('Add person', 'أضف شخص'),
        'user-round-plus',
        'btn primary full',
      ) +
      (join ? '<div class="error" role="alert"></div>' : '')
    );
  }
  function invitation() {
    document.title = room.title + ' · Sofra';
    main.innerHTML =
      '<section class="box narrow"><div class="well yellow">' +
      icon('utensils', 27) +
      '</div><h1>' +
      named(room.title) +
      '</h1><p>' +
      named(room.host) +
      t(' invited you to split this bill.', ' دعاك لمشاركة الفاتورة.') +
      '</p>' +
      (room.locked
        ? '<div class="note">' +
          icon('lock') +
          t(
            'This bill is finalized. Open it in the browser you used to join.',
            'الحساب اتثبت. افتحه من نفس المتصفح اللي انضميت منه.',
          ) +
          '</div>'
        : personForm(true)) +
      '</section>';
  }
  const fullLink = (who) => location.origin + '/#b=' + room.code + '.' + (who ? who.seat : room.group);
  function inviteModal() {
    if (demo)
      return modal(
        t('Try another view', 'جرّب عرض تاني'),
        '<p>' +
          t(
            'In this sample, use “View as” to switch between the organizer and guests.',
            'في المثال ده، بدّل بين المنظم والضيوف من قائمة العرض.',
          ) +
          '</p>' +
          button('close', t('Got it', 'تمام'), 'check', 'btn primary full'),
      );
    if (!isHost()) return;
    const expired = Date.now() >= room.expires;
    const namedSeats = room.people.filter((p) => p.seat);
    const qr = qrcode(0, 'M');
    qr.addData(fullLink());
    qr.make();
    modal(
      t('Invite your team', 'شارك مع زملائك'),
      '<div class="invite">' +
        (expired
          ? '<p>' +
            t(
              'These links have expired. Renew to share the bill again.',
              'انتهت صلاحية الدعوات. جدّدها عشان تشارك الفاتورة تاني.',
            ) +
            '</p>'
          : '<p>' +
            t('Anyone with an invitation can use it until ', 'أي حد معاه الدعوة يقدر يستخدمها لحد ') +
            timeLabel(room.expires) +
            '.</p>' +
            (namedSeats.length
              ? '<div class="seats"><h3>' +
                t('Personal links', 'الروابط الشخصية') +
                '</h3><small>' +
                t(
                  'Send each link privately. It opens as that person.',
                  'ابعت كل رابط لصاحبه بس. الرابط بيفتح باسمه.',
                ) +
                '</small>' +
                each(
                  namedSeats,
                  (p) =>
                    '<div class="seat">' +
                    avatar(p) +
                    '<b>' +
                    named(p.name) +
                    '</b>' +
                    button(
                      'seatCopy',
                      t('Copy link', 'انسخ الرابط'),
                      'copy',
                      'btn compact outline',
                      'data-i="' + p.id + '"',
                    ) +
                    (navigator.share
                      ? tool('seatSend', t('Share', 'مشاركة'), 'share-2', 'data-i="' + p.id + '"')
                      : '') +
                    '</div>',
                ) +
                '</div>'
              : '') +
            '<details class="group-invite" ' +
            (namedSeats.length ? '' : 'open') +
            '><summary>' +
            t('One group link', 'رابط واحد للمجموعة') +
            '</summary><small>' +
            (room.locked
              ? t(
                  'For returning guests on their original browser.',
                  'للزملاء اللي انضموا قبل كده من نفس المتصفح.',
                )
              : t(
                  'New guests enter their name once. Use a personal link for anyone listed above.',
                  'الزملاء الجدد يكتبوا اسمهم مرة واحدة. استخدم الروابط الشخصية للأسماء اللي فوق.',
                )) +
            '</small><div class="qr">' +
            qr.createSvgTag({ cellSize: 5, margin: 20, scalable: true }) +
            '</div><input readonly aria-label="Link" id="linkText" dir="ltr" value="' +
            esc(fullLink()) +
            '"><div class="actions">' +
            button('copy', t('Copy group link', 'نسخ رابط المجموعة'), 'copy', 'btn primary grow') +
            (navigator.share ? button('native', t('Share', 'مشاركة'), 'share-2', 'btn light') : '') +
            '</div></details>') +
        (!room.locked
          ? button('add', t('Add a personal link', 'أضف رابط شخصي'), 'user-round-plus', 'btn light full')
          : '') +
        button(
          'renewPrompt',
          t('Replace all links', 'تجديد كل الروابط'),
          'refresh-cw',
          expired ? 'btn primary full' : 'btn simple full',
        ) +
        '</div>',
    );
  }
  function demoBanner() {
    return (
      '<div class="demo-bar"><div class="with-icon">' +
      icon('mouse-pointer-click') +
      '<b>' +
      t('Sample bill', 'فاتورة تجريبية') +
      '</b></div><label>' +
      t('View as', 'اعرض كـ') +
      ' <select id="viewAs">' +
      each(
        demo.people,
        (p) =>
          '<option value="' +
          p.id +
          '" ' +
          (p.id === myId() ? 'selected' : '') +
          '>' +
          esc(p.name) +
          (p.id === 0 ? t(' (Host)', ' (المنظم)') : '') +
          '</option>',
      ) +
      '</select></label>' +
      button('home', t('Exit demo', 'خروج'), 'x', 'btn simple') +
      '</div>'
    );
  }
  function roomPage() {
    const r = room,
      c = C.calc(r),
      locked = r.locked,
      host = isHost(),
      me = byId(myId());
    if (!byId(activeId) || !host || locked) activeId = myId();
    const person = byId(activeId),
      individual = c.people.find((p) => p.id === activeId);
    const frozen = locked || (!host && C.reserved(me));
    const immediate = !host && canPay(me, individual);
    const status = c.settled ? 'settled' : locked ? 'collecting' : 'open';
    document.title = r.title + ' · Sofra';
    main.innerHTML =
      '<div class="wrap subpage live">' +
      (demo ? demoBanner() : '') +
      '<div id="conn" ' +
      (offline ? '' : 'hidden') +
      ' class="note warning">' +
      icon('wifi') +
      t('Offline · Reconnecting to Sofra…', 'الاتصال انقطع. بنحاول نتصل تاني…') +
      '</div>' +
      '<div class="page-top room-head"><div><div class="line"><h1>' +
      named(r.title) +
      '</h1><span class="pill ' +
      status +
      '">' +
      titles()[status] +
      '</span></div>' +
      '<div class="hosted">' +
      avatar(me) +
      '<span>' +
      named(me.name) +
      (host ? t(' · Host', ' · المنظم') : t(' · Hosted by ', ' · تنظيم ') + named(r.people[0].name)) +
      '</span><span class="sep"></span>' +
      amt(c.total) +
      '</div></div>' +
      '<div class="actions">' +
      (host ? button('share', t('Invite', 'مشاركة'), 'share-2', 'btn primary') : '') +
      (host && locked ? button('summary', t('Summary', 'الملخص'), 'clipboard-list', 'btn light') : '') +
      (host ? tool('manage', t('Manage bill', 'إدارة الفاتورة'), 'ellipsis', '', 'tool framed') : '') +
      '</div></div>' +
      (!host && !frozen
        ? '<div class="guest-tip">' +
          icon('check', 17) +
          '<span>' +
          t(
            r.hasPayLink || demo
              ? 'Pick your items and open InstaPay. The host will see your items and the requested amount.'
              : 'Your selections save automatically.',
            r.hasPayLink || demo
              ? 'اختار أكلك وافتح إنستاباي. المنظم هيشوف طلبك والمبلغ المطلوب.'
              : 'اختياراتك بتتحفظ تلقائيًا.',
          ) +
          '</span></div>'
        : '') +
      '<div class="layout"><div class="stack">' +
      (!frozen
        ? '<section class="box picks">' +
          (activeId !== myId()
            ? '<div class="note">' +
              icon('pen-line') +
              '<span>' +
              t('Picking for ', 'بتختار لـ ') +
              named(person.name) +
              '</span>' +
              button('self', t('Back to me', 'ارجع لاختياراتي'), '', 'btn simple') +
              '</div>'
            : '') +
          '<div class="section-head"><h2>' +
          (activeId === myId()
            ? t('Pick your items', 'اختار أكلك')
            : t('Pick for ', 'اختار لـ ') + named(person.name)) +
          '</h2><span class="count">' +
          (c.left ? c.left + t(' left', ' متبقي') : t('All picked', 'تم التوزيع')) +
          '</span></div>' +
          '<div class="meter"><div style="width:' +
          100 * (1 - c.left / r.items.reduce((n, it) => n + (it.shared ? 1 : it.qty), 0)) +
          '%"></div></div>' +
          '<div class="pick-list">' +
          each(r.items, (it, i) => pickRow(it, i, person, c)) +
          '</div>' +
          '<div class="picks-footer">' +
          icon('users', 17) +
          t(
            'Shared dishes are split equally between those who pick them.',
            'الأطباق المشتركة بتتقسم بالتساوي بين اللي اختاروها.',
          ) +
          '</div></section>'
        : '<div class="mobile-amount">' + personal(c, person, individual) + '</div>') +
      '<div class="mobile-amount">' +
      (!frozen ? personal(c, person, individual) : '') +
      '</div>' +
      (host ? team(c) : '') +
      '<section class="box order"><div class="section-head"><h2>' +
      t('Full bill', 'الفاتورة كاملة') +
      '</h2>' +
      (host && !locked ? button('edit', t('Edit', 'تعديل'), 'pen-line', 'btn simple') : '') +
      '</div>' +
      each(r.items, (it) =>
        row(
          '<bdi>' + it.qty + ' × ' + esc(it.name) + '</bdi>' + (it.shared ? ' ' + icon('users', 15) : ''),
          price(it.amount),
        ),
      ) +
      row(t('Subtotal', 'قبل المصاريف'), price(c.subtotal), 'subtotal') +
      each(C.feeKeys, (k) =>
        r.fees[k] ? row(fees()[k], price(r.fees[k] * (k === 'discount' ? -1 : 1))) : '',
      ) +
      row(t('Total', 'الإجمالي'), amt(c.total), 'grand') +
      '</section></div>' +
      '<div class="stack sticky side"><div class="desktop-amount">' +
      personal(c, person, individual) +
      '</div>' +
      (host ? hostPanel(c) : '') +
      '</div></div>' +
      (host ? '<div class="mobile-summary">' + hostPanel(c) + '</div>' : '') +
      (!frozen
        ? '<div class="mobile-bottom"><div><small>' +
          (immediate
            ? individual.payNow
              ? t('Pay now', 'ادفع الآن')
              : t('After finalization', 'بعد التثبيت')
            : t('Est. share', 'نصيبك المبدئي')) +
          '</small>' +
          amt(immediate ? individual.payNow : individual.total) +
          '</div>' +
          (immediate
            ? instaButton(false)
            : button('scrollSummary', t('Review', 'راجع الحساب'), 'receipt-text', 'btn primary')) +
          '</div>'
        : '') +
      '</div>';
  }
  function pickRow(it, i, p, c) {
    const mine = p.counts[i],
      rem = c.remaining[i],
      who = room.people.filter((u) => u.counts[i]);
    const meta = it.shared
      ? t('Shared · ', 'مشترك · ') + (c.picked?.[i] ?? who.length) + t(' joined', ' مشارك')
      : it.qty + t(' ordered · ', ' وحدات · ') + rem + t(' left', ' متبقي');
    return (
      '<div class="pick-row"><div class="pick-text"><b>' +
      named(it.name) +
      '</b><div class="subtle">' +
      (it.shared ? icon('users', 15) : '') +
      meta +
      '</div>' +
      (who.length && isHost()
        ? '<div class="picked-names">' +
          each(
            who,
            (u) =>
              '<span class="mini-name color' +
              u.color +
              '">' +
              named(u.name) +
              (u.counts[i] > 1 ? ' ×' + u.counts[i] : '') +
              '</span>',
          ) +
          '</div>'
        : '') +
      '</div>' +
      '<div class="unit">' +
      price(it.shared ? it.amount : Math.round(it.amount / it.qty)) +
      '<small>' +
      (it.shared
        ? t('whole dish', 'الطبق كله')
        : it.amount % it.qty
          ? t('approx. each', 'تقريباً للوحدة')
          : t('each', 'للوحدة')) +
      '</small></div>' +
      (it.shared
        ? button(
            'delta',
            mine ? t('Joined', 'مشارك') : t('Share', 'شارك'),
            mine ? 'check' : 'plus',
            'btn share-pick ' + (mine ? 'on' : ''),
            'data-i="' + i + '" data-d="' + (mine ? -1 : 1) + '" aria-pressed="' + !!mine + '"',
          )
        : '<div class="stepper ' +
          (mine ? 'on' : '') +
          '" dir="ltr">' +
          tool(
            'delta',
            t('Remove one ', 'حذف وحدة ') + it.name,
            'minus',
            'data-i="' + i + '" data-d="-1" ' + (!mine ? 'disabled' : ''),
          ) +
          '<b>' +
          mine +
          '</b>' +
          tool(
            'delta',
            t('Add one ', 'إضافة وحدة ') + it.name,
            'plus',
            'data-i="' + i + '" data-d="1" ' + (!rem ? 'disabled' : ''),
          ) +
          '</div>') +
      '</div>'
    );
  }
  function personal(c, p, m) {
    const self = p.id === myId(),
      host = isHost(),
      r = room;
    if (!host && m.active && !r.locked && (r.hasPayLink || demo)) return earlyPanel(p, m);
    return (
      '<section class="box personal">' +
      '<div class="eyebrow">' +
      (self
        ? !host && m.paid
          ? t('Remaining balance', 'المبلغ المتبقي')
          : t('Your share', 'نصيبك')
        : t('Share for ', 'حساب ') + named(p.name)) +
      (r.locked ? '' : ' · ' + t('Estimate', 'مبدئي')) +
      '</div><div class="big-amt">' +
      amt(!host && m.paid ? m.balance : m.total) +
      '</div>' +
      (!host && m.paid
        ? row(t('Final share', 'نصيبك النهائي'), amt(m.total)) + row(t('Received', 'تم استلام'), amt(m.paid))
        : '') +
      (m.active
        ? '<div class="my-lines">' +
          each(r.items, (it, i) =>
            p.counts[i]
              ? row(
                  (it.shared ? icon('users', 15) + ' ' : p.counts[i] + ' × ') + named(it.name),
                  price(m.lines[i]),
                )
              : '',
          ) +
          each(C.feeKeys, (k) => (r.fees[k] ? row(fees()[k], price(m[k])) : '')) +
          '</div>'
        : '<p>' +
          (r.locked
            ? t('No items selected.', 'لم يتم اختيار أصناف.')
            : t('Pick an item to see your share here.', 'اختار صنف عشان يظهر حسابك هنا.')) +
          '</p>') +
      (!r.locked
        ? '<small>' +
          (r.mode === 'equal'
            ? t('Fees split equally.', 'المصاريف بالتساوي.')
            : t('Fees based on food cost.', 'المصاريف حسب الطلب.')) +
          ' ' +
          t('Totals may change before the host finalizes.', 'الإجمالي ممكن يتغير لحد تثبيت الحساب.') +
          '</small>' +
          (!host && m.active
            ? '<div class="note">' +
              icon('check') +
              t(
                'Saved. The host can add their personal InstaPay link for early payment.',
                'تم الحفظ. المنظم يقدر يضيف رابط إنستاباي الشخصي للدفع المبكر.',
              ) +
              '</div>'
            : '')
        : host
          ? '<div class="note">' +
            icon('check') +
            t('You covered the bill. This share stays with you.', 'أنت دفعت الفاتورة. نصيبك محسوب عليك.') +
            '</div>'
          : paymentPanel(p, m)) +
      '</section>'
    );
  }
  function canPay(p, q) {
    return (
      q.active &&
      (room.hasPayLink || demo) &&
      !['reported', 'confirmed'].includes(p.payment) &&
      (q.payNow > 0 || (!room.locked && q.quote?.variable && !q.paid)) &&
      (!q.pending || q.pending === q.payNow)
    );
  }
  function instaButton(full = true) {
    return button(
      'openPay',
      demo ? t('Try InstaPay', 'جرّب إنستاباي') : t('Open InstaPay', 'افتح إنستاباي'),
      'smartphone',
      'btn instapay' + (full ? ' full' : ''),
    );
  }
  function earlyPanel(p, q) {
    const v = q.quote;
    return (
      '<section class="box personal"><div class="eyebrow">' +
      (q.paid
        ? t('Received by host', 'استلمه المنظم')
        : q.payNow
          ? t('Pay now', 'ادفع الآن')
          : t('Awaiting the final split', 'في انتظار التقسيم النهائي')) +
      '</div><div class="big-amt">' +
      amt(q.paid || q.payNow) +
      '</div><div class="my-lines">' +
      each(room.items, (it, i) =>
        p.counts[i]
          ? row(
              (it.shared ? icon('users', 15) + ' ' : p.counts[i] + ' × ') + named(it.name),
              it.shared ? t('Later', 'لاحقًا') : price(Math.floor((it.amount * p.counts[i]) / it.qty)),
            )
          : '',
      ) +
      each(C.feeKeys, (k) => (v.fees[k] ? row(fees()[k], price(v.fees[k])) : '')) +
      '</div>' +
      (v.variable
        ? '<div class="note">' +
          icon('clock-3') +
          '<span>' +
          (q.payNow || q.paid
            ? t(
                'Shared dishes, equal fees and rounding are settled later. Any payment the host confirms is deducted.',
                'الأطباق المشتركة والرسوم المتساوية وفروق التقريب بتتحسب بعد التثبيت. أي مبلغ المنظم يأكده بيتخصم.',
              )
            : t(
                'Your items can be sent now. Wait for the final amount before transferring money.',
                'تقدر تبعت اختياراتك دلوقتي. استنى المبلغ النهائي قبل تحويل أي فلوس.',
              )) +
          '</span></div>'
        : '') +
      paymentPanel(p, q) +
      '</section>'
    );
  }
  function releaseButton(p) {
    return p.checkout && !p.paid && p.payment === 'due'
      ? button(
          'releaseAsk',
          room.locked
            ? t('Cancel unpaid request', 'إلغاء طلب لم يُدفع')
            : t('Change my items', 'تعديل اختياراتي'),
          'pen-line',
          'btn simple full',
          'data-i="' + p.id + '"',
        )
      : '';
  }
  function paymentPanel(p, m) {
    const transfer = m.pending || m.payNow;
    if (p.payment === 'confirmed' || (m.paid && !room.locked))
      return (
        '<div class="note">' +
        icon('circle-check') +
        t('Payment confirmed by host', 'المنظم أكد استلام المبلغ') +
        '</div>'
      );
    if (p.payment === 'reported')
      return (
        '<div class="note warning">' +
        icon('clock-3') +
        t('Reported. Waiting for the host to verify your transfer.', 'تم الإبلاغ. في انتظار تأكيد المنظم.') +
        '</div>'
      );
    if (!m.balance && room.locked)
      return '<div class="note">' + icon('check') + t('Nothing to pay', 'مفيش مبلغ مستحق') + '</div>';
    const linked = room.hasPayLink || demo;
    const mismatch = m.pending && m.pending !== m.payNow;
    const tapped = p.checkout?.pending;
    return (
      (tapped
        ? '<div class="note received-order">' +
          icon('check') +
          '<span>' +
          t('Items sent to ', 'تم إرسال طلبك إلى ') +
          named(room.people[0].name) +
          ' · ' +
          timeLabel(p.checkout.at) +
          '</span></div>'
        : '') +
      (mismatch
        ? '<div class="note warning"><span>' +
          t('Earlier request for ', 'سبق طلب ') +
          amt(m.pending) +
          t(
            '. If you paid, wait for confirmation before sending more. Otherwise cancel that request to pay the final amount.',
            '. لو دفعت، استنى التأكيد قبل أي تحويل جديد. لو لسه، الغِ الطلب وادفع المبلغ النهائي.',
          ) +
          '</span></div>'
        : '<h3>' +
          t('Pay ', 'ادفع لـ ') +
          named(room.people[0].name) +
          '</h3>' +
          (!linked && room.pay
            ? '<div class="pay-address">' +
              named(room.pay) +
              tool('copyAddress', t('Copy address', 'نسخ العنوان'), 'copy') +
              '</div>'
            : '') +
          ((transfer && room.pay && !demo) || (transfer && linked)
            ? button('copyAmount', t('Copy amount', 'انسخ المبلغ'), 'copy', 'btn light full')
            : '') +
          (canPay(p, m) ? instaButton() : '') +
          '<small>' +
          (demo
            ? t('Practice only. No money moves.', 'تجربة فقط بدون تحويل.')
            : linked
              ? transfer
                ? t(
                    'Enter the amount in InstaPay and check the recipient. Only the host can confirm receipt.',
                    'اكتب المبلغ في إنستاباي وراجع اسم المستلم. المنظم بس يقدر يؤكد الاستلام.',
                  )
                : t('No transfer is due yet.', 'لا يوجد مبلغ للتحويل الآن.')
              : room.pay
                ? t('Transfer to the address above in InstaPay.', 'حوّل للعنوان اللي فوق في إنستاباي.')
                : t('Pay the host directly.', 'ادفع للمنظم مباشرة.')) +
          '</small>') +
      (transfer && (room.locked || tapped)
        ? button('report', t('I’ve paid · Optional', 'دفعت · اختياري'), 'check', 'btn light full')
        : '') +
      releaseButton(p)
    );
  }
  async function sendAndOpen(b) {
    const p = byId(myId()),
      q = C.calc(room).people.find((x) => x.id === p.id);
    C.need(!isHost() && canPay(p, q), 'changed', 409);
    const id = ++epoch;
    b.disabled = true;
    const label = b.innerHTML;
    b.textContent = t('Saving items…', 'جاري الحفظ…');
    try {
      const saved = await post({ action: 'opened', counts: JSON.stringify(p.counts), amount: q.payNow });
      if (id !== epoch) return;
      openRoom(saved);
      window.scrollTo(0, 0);
      if (demo) {
        notify(
          t(
            'Sample sent. Switch to the host to see the items.',
            'اختياراتك اتسجلت. بدّل للمنظم عشان تشوفها.',
          ),
        );
        return;
      }
      const link = C.payment(saved.pay);
      C.need(/^https:\/\//i.test(link), 'pay');
      // Same tab works when mobile browsers suppress new windows. Navigation
      // can happen only after storage acknowledged the exact selection.
      window.location.assign(link);
    } finally {
      b.disabled = false;
      b.innerHTML = label;
    }
  }
  function team(c) {
    const r = room;
    const entries = r.people.map((p, i) => ({ p, q: c.people[i] }));
    const filters = r.locked || r.people.some((p) => p.openedAt || p.paid);
    const visible = entries.filter(
      ({ p, q }) =>
        !filters ||
        payFilter === 'all' ||
        (p.id && (payFilter === 'tapped' ? p.openedAt : payFilter === 'paid' ? q.paid > 0 : q.balance > 0)),
    );
    return (
      '<section class="box team"><div class="section-head"><h2>' +
      (filters ? t('Payment tracker', 'متابعة الدفع') : t('Everyone', 'المشاركين')) +
      ' <span class="light-num">' +
      r.people.length +
      '</span></h2>' +
      (!r.locked ? button('add', t('Add person', 'أضف شخص'), 'user-round-plus', 'btn simple') : '') +
      '</div>' +
      (filters
        ? '<div class="tracker">' +
          each(['all', 'tapped', 'pending', 'paid'], (key) =>
            button(
              'paymentFilter',
              {
                all: t('All', 'الكل'),
                tapped: 'InstaPay',
                pending: t('Outstanding', 'متبقي'),
                paid: t('Received', 'تم الاستلام'),
              }[key],
              '',
              'btn compact ' + (payFilter === key ? 'primary' : 'light'),
              'data-key="' + key + '"',
            ),
          ) +
          '</div>'
        : '') +
      (each(visible, ({ p, q }) => {
        const self = p.id === 0,
          state =
            p.payment === 'confirmed'
              ? t('Received', 'تم الاستلام') + ' · ' + timeLabel(p.confirmedAt || r.created)
              : p.payment === 'reported'
                ? t('Reported · Verify', 'أبلغ بالدفع · راجع')
                : p.checkout?.pending || (p.openedAt && !p.paid)
                  ? t('InstaPay tapped · Unconfirmed', 'ضغط إنستاباي · غير مؤكد')
                  : q.paid
                    ? t('Part paid', 'دفع جزء')
                    : self
                      ? t('Host share', 'نصيب المنظم')
                      : r.locked
                        ? q.total
                          ? t('Unpaid', 'لم يدفع')
                          : t('Nothing due', 'لا يوجد مستحق')
                        : q.active
                          ? t('Picks saved', 'تم الحفظ')
                          : t('No picks yet', 'لسه مختارش');
        const action =
          !(self || (!r.locked && !p.checkout && !q.paid)) && (q.total || p.checkout)
            ? button(
                'paidMenu',
                p.payment === 'confirmed'
                  ? t('Undo', 'تراجع')
                  : p.payment === 'partial' || !(q.pending || q.payNow)
                    ? t('Details', 'تفاصيل')
                    : t('Confirm', 'تأكيد'),
                '',
                'btn compact ' + (p.payment === 'confirmed' ? 'simple' : 'outline'),
                'data-i="' + p.id + '"',
              )
            : !r.locked
              ? tool('person', t('Manage ', 'إدارة ') + p.name, 'ellipsis', 'data-i="' + p.id + '"')
              : '';
        const snap = p.checkout,
          counts = snap?.counts || p.counts;
        return (
          '<div class="diner"><div class="person">' +
          avatar(p) +
          '<div class="list-copy"><div class="line"><b>' +
          named(p.name) +
          '</b>' +
          (self ? hostTag() : '') +
          '</div><small class="' +
          (p.payment === 'confirmed' ? 'green' : p.openedAt || p.payment === 'reported' ? 'orange' : '') +
          '">' +
          state +
          '</small></div><b class="push">' +
          amt(!r.locked && snap ? snap.amount : q.total) +
          '</b>' +
          action +
          '</div>' +
          (p.openedAt
            ? '<div class="sent-items"><div class="sent-heading">' +
              icon('smartphone', 15) +
              '<strong>InstaPay</strong> · ' +
              timeLabel(p.openedAt) +
              (snap ? ' · ' + amt(snap.amount) : '') +
              '</div><div class="chips">' +
              each(r.items, (it, j) =>
                counts[j]
                  ? '<span>' +
                    (it.shared ? icon('users', 14) : counts[j] + ' × ') +
                    named(it.name) +
                    '</span>'
                  : '',
              ) +
              '</div>' +
              (q.paid
                ? '<small>' +
                  t('Received ', 'تم استلام ') +
                  amt(q.paid) +
                  (r.locked && q.balance ? ' · ' + t('Left ', 'باقي ') + amt(q.balance) : '') +
                  '</small>'
                : '') +
              '</div>'
            : '') +
          '</div>'
        );
      }) || '<p class="empty">' + t('No matches yet.', 'لا توجد نتائج.') + '</p>') +
      '</section>'
    );
  }
  function hostPanel(c) {
    if (!room.locked) {
      return (
        '<section class="box host-panel"><h3>' +
        t('Host controls', 'إدارة الفاتورة') +
        '</h3>' +
        row(t('Items left', 'الوحدات المتبقية'), c.left) +
        row(t('InstaPay tapped', 'ضغطوا إنستاباي'), room.people.filter((p) => p.openedAt).length) +
        row(t('Received', 'تم الاستلام'), amt(c.received)) +
        row(
          t('Picked items', 'اختاروا أصناف'),
          c.people.filter((p) => p.active).length + ' / ' + room.people.length,
        ) +
        button(
          'review',
          t('Finalize bill', 'ثبّت الحساب'),
          'lock',
          'btn primary full',
          c.left ? 'disabled' : '',
        ) +
        '<small>' +
        (c.left
          ? t('Assign all items to unlock final totals.', 'وزّع كل الأصناف عشان تثبّت الحساب.')
          : t('Check everyone’s share before collecting.', 'راجع نصيب كل واحد قبل التحصيل.')) +
        '</small></section>'
      );
    }
    return (
      '<section class="box host-panel"><div class="line"><h3>' +
      t('Payments', 'المدفوعات') +
      '</h3>' +
      icon(c.settled ? 'circle-check' : 'wallet', 22) +
      '</div>' +
      row(
        t('People paid', 'عدد اللي دفعوا'),
        room.people.filter((p) => p.payment === 'confirmed').length +
          ' / ' +
          c.people.filter((q) => q.id !== 0 && q.total > 0).length,
      ) +
      row(t('To collect', 'المطلوب تحصيله'), amt(c.due)) +
      row(t('Received', 'تم الاستلام'), amt(c.received)) +
      '<div class="meter"><div style="width:' +
      (c.due ? (100 * c.received) / c.due : 100) +
      '%"></div></div>' +
      row(t('Outstanding', 'المتبقي'), amt(c.due - c.received), 'grand') +
      '<small>' +
      (c.settled
        ? t('Everyone is settled.', 'كل الحسابات اتسددت.')
        : t(
            'Verify each transfer in InstaPay before you confirm. Tapping a link or reporting a payment leaves the balance unchanged.',
            'راجع كل تحويل في إنستاباي قبل تأكيده. الضغط على الرابط أو الإبلاغ بالدفع مش بيقلل المبلغ المتبقي.',
          )) +
      '</small></section>'
    );
  }
  function manage() {
    const canOpen = !room.people.some(C.reserved);
    modal(
      t('Manage bill', 'إدارة الفاتورة'),
      (!room.locked
        ? button('edit', t('Edit items and fees', 'تعديل الأصناف والمصاريف'), 'pen-line', 'btn light full') +
          button('share', t('Invite your team', 'ادعُ زملاءك'), 'qr-code', 'btn light full')
        : button(
            'unlockPrompt',
            t('Reopen for changes', 'افتح للتعديل'),
            'lock-open',
            'btn light full',
            canOpen ? '' : 'disabled',
          ) + (!canOpen ? '<small>' + translated('hasPaid') + '</small>' : '')) +
        button('summary', t('Bill summary', 'ملخص الفاتورة'), 'clipboard-list', 'btn light full') +
        (!demo
          ? button('deletePrompt', t('Delete this bill', 'حذف الفاتورة'), 'trash-2', 'btn simple danger full')
          : ''),
    );
  }
  function personMenu(id) {
    const p = byId(id),
      m = C.calc(room).people.find((x) => x.id === id);
    const data = 'data-i="' + id + '"';
    modalRev = room.rev;
    modal(
      named(p.name),
      '<p>' +
        (p.manual
          ? t(
              'Send this person a private link, or select their items here.',
              'ابعت للشخص ده رابط خاص أو اختار طلبه من هنا.',
            )
          : t('Any changes here will update this person’s share.', 'أي تعديل هنا هيغير حساب الشخص ده.')) +
        '</p>' +
        each(room.items, (it, i) =>
          p.counts[i] ? row((it.shared ? '' : p.counts[i] + ' × ') + named(it.name), price(m.lines[i])) : '',
        ) +
        row(t('Estimated total', 'الحساب المبدئي'), amt(m.total), 'grand') +
        (p.seat && Date.now() < room.expires
          ? button('seatCopy', t('Copy personal link', 'انسخ الرابط الشخصي'), 'copy', 'btn light full', data)
          : '') +
        button('selectPerson', t('Pick items', 'اختار الأصناف'), 'utensils', 'btn primary full', data) +
        (id !== 0
          ? button(
              'removePerson',
              t('Remove & release items', 'حذف وإلغاء اختياراته'),
              'user-round-minus',
              'btn simple danger full',
              data,
            )
          : ''),
    );
  }
  function review() {
    const c = C.calc(room);
    modalRev = room.rev;
    const pending = room.people.filter((p) => p.id !== 0 && !p.counts.some(Boolean));
    modal(
      t('Finalize this bill?', 'تثبيت الحساب؟'),
      '<p>' +
        t(
          'Everyone’s amount will be fixed and payment details will be visible.',
          'كل مبلغ هيتثبت وبيانات الدفع هتظهر للمشاركين.',
        ) +
        '</p>' +
        each(room.people, (p, i) =>
          row(named(p.name) + (i === 0 ? ' ' + hostTag() : ''), amt(c.people[i].total)),
        ) +
        row(t('Bill total', 'الإجمالي'), amt(c.total), 'grand') +
        (pending.length
          ? '<div class="note warning">' +
            icon('circle-alert') +
            '<div>' +
            t('No items picked · ', 'لم يختاروا أي أصناف · ') +
            each(pending, (p, i) => (i ? '، ' : '') + named(p.name)) +
            '</div></div>'
          : '') +
        button('lock', t('Finalize & collect', 'تثبيت وبدء التحصيل'), 'lock', 'btn primary full') +
        button('close', t('Keep picking', 'العودة للاختيارات'), '', 'btn simple full'),
    );
  }
  function paymentMenu(id) {
    const p = byId(id),
      q = C.calc(room).people.find((x) => x.id === id);
    const amount = q.pending || q.payNow;
    const data =
      'data-i="' +
      id +
      '" data-state="' +
      p.payment +
      '" data-stamp="' +
      (p.checkout?.at || 0) +
      '" data-amount="' +
      amount +
      '"';
    modal(
      named(p.name),
      '<div class="big-amt">' +
        amt(amount || q.paid) +
        '</div><p>' +
        (amount
          ? t(
              'Check the exact amount in your account before confirming. A tap alone does not prove payment.',
              'راجع المبلغ في حسابك قبل التأكيد. فتح الرابط وحده مش إثبات دفع.',
            )
          : q.paid
            ? t(
                'Undo removes the recorded payment in Sofra. No money will be returned.',
                'التراجع بيلغي تسجيل الاستلام فقط. مش بيرجع أي فلوس.',
              )
            : t('Waiting for final amounts.', 'في انتظار التثبيت.')) +
        '</p>' +
        each(room.items, (it, j) =>
          p.counts[j]
            ? row(
                (it.shared ? '' : p.counts[j] + ' × ') + named(it.name),
                !room.locked && it.shared
                  ? t('Later', 'لاحقًا')
                  : price(room.locked ? q.lines[j] : Math.floor((it.amount * p.counts[j]) / it.qty)),
              )
            : '',
        ) +
        each(C.feeKeys, (k) => {
          const value = room.locked ? q[k] : q.quote.fees[k];
          return value ? row(fees()[k], price(value)) : '';
        }) +
        (q.paid ? row(t('Already received', 'تم استلام'), amt(q.paid)) : '') +
        (room.locked ? row(t('Outstanding', 'المتبقي'), amt(q.balance), 'grand') : '') +
        (amount
          ? button(
              'confirm',
              t('Confirm received', 'تأكيد الاستلام') + ' · ' + plain(amount),
              'check',
              'btn primary full',
              data,
            )
          : '') +
        (p.payment !== 'due'
          ? button(
              'reset',
              p.payment === 'reported' && q.paid
                ? t('Reject latest report only', 'رفض آخر بلاغ فقط')
                : q.paid
                  ? t('Undo received payments', 'إلغاء تسجيل المدفوعات')
                  : t('Mark unpaid', 'لم يدفع'),
              'rotate-ccw',
              'btn light full',
              data,
            )
          : '') +
        (p.checkout && !q.paid && p.payment === 'due'
          ? button(
              'releaseAsk',
              t('Clear unpaid request', 'إلغاء طلب غير مدفوع'),
              'rotate-ccw',
              'btn light full',
              data,
            )
          : '') +
        (amount ? button('remind', t('Copy a reminder', 'انسخ تذكير'), 'copy', 'btn simple full', data) : ''),
    );
  }
  function summary() {
    const c = C.calc(room);
    const text =
      room.title +
      ' · ' +
      (room.locked ? t('Final', 'نهائي') : t('Estimate', 'مبدئي')) +
      '\n' +
      each(room.people, (p, i) => {
        const m = c.people[i];
        return (
          '\n' +
          p.name +
          ' — EGP ' +
          plain(m.total) +
          (i === 0
            ? t(' (Host)', ' (المنظم)')
            : p.payment === 'confirmed'
              ? ' ✓'
              : m.paid
                ? t(' · Received ', ' · تم استلام ') +
                  plain(m.paid) +
                  t(' · Left ', ' · متبقي ') +
                  plain(m.balance)
                : m.balance
                  ? t(' · Unpaid', ' · غير مدفوع')
                  : '') +
          '\n' +
          each(room.items, (it, j) =>
            p.counts[j]
              ? '  ' +
                (it.shared ? t('Shared ', 'مشترك ') : p.counts[j] + ' × ') +
                it.name +
                ' · ' +
                plain(m.lines[j]) +
                '\n'
              : '',
          ) +
          each(C.feeKeys, (k) => (m[k] ? '  ' + fees()[k] + ' · ' + plain(m[k]) + '\n' : ''))
        );
      }) +
      '\n' +
      t('Total', 'الإجمالي') +
      ' · EGP ' +
      plain(c.total) +
      (!room.locked && c.left ? '\n' + t('Unassigned portions', 'وحدات غير موزعة') + ' · ' + c.left : '') +
      (room.locked && room.pay && !demo ? '\nInstaPay · ' + room.pay : '');
    modal(
      t('Bill summary', 'ملخص الفاتورة'),
      '<textarea readonly rows="12" id="summaryText" aria-label="Summary" dir="auto">' +
        esc(text) +
        '</textarea>' +
        button('copySummary', t('Copy summary', 'نسخ الملخص'), 'copy', 'btn primary full'),
    );
  }
  async function copy(text) {
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {}
    if (!ok) {
      const el = document.createElement('textarea');
      el.style.cssText = 'position:fixed;inset:0;opacity:0';
      el.value = text;
      (dialog.open ? dialog : document.body).appendChild(el);
      el.focus();
      el.select();
      el.setSelectionRange(0, el.value.length);
      try {
        ok = document.execCommand('copy');
      } catch {}
      el.remove();
    }
    if (ok) {
      if (dialog.open) {
        const msg = document.createElement('div');
        msg.className = 'copy-ok';
        msg.textContent = t('Copied', 'تم النسخ');
        dialog.appendChild(msg);
        setTimeout(() => msg.remove(), 1700);
      } else notify(t('Copied', 'تم النسخ'));
    } else {
      modal(
        t('Select and copy', 'حدد وانسخ'),
        '<textarea readonly id="copyText">' + esc(text) + '</textarea>',
      );
      $('#copyText').select();
    }
  }
  async function post(d) {
    d.edition = room.edition;
    if (demo) {
      C.act(demo, myId(), d, 'sample');
      return C.project(demo, myId());
    }
    return request('/api/bills/' + room.code, d);
  }
  async function update(d) {
    const id = ++epoch;
    const r = await post(d);
    if (id !== epoch) return;
    close();
    offline = false;
    if (r.deleted) {
      gotoPath('/');
      await route();
      return;
    }
    if (d.action === 'join' || d.action === 'lock' || d.action === 'unlock') {
      payFilter = 'all';
      window.scrollTo(0, 0);
    }
    if (d.action === 'opened' || d.action === 'release') window.scrollTo(0, 0);
    if (d.action === 'add') activeId = demo ? r.people.at(-1).id : 0;
    if (d.action === 'ready' && activeId !== r.me) activeId = r.me;
    openRoom(r);
    if (d.action === 'add' || d.action === 'renew') {
      window.scrollTo(0, 0);
      if (!demo) inviteModal();
    }
  }
  async function refresh(force = false) {
    if (demo || current !== 'room' || (!force && (dialog.open || busy || document.hidden)) || room.invite)
      return;
    const token = epoch,
      r = room;
    try {
      const fresh = await request('/api/bills/' + r.code);
      if (token !== epoch || r !== room || current !== 'room' || (!force && (dialog.open || busy))) return;
      if (fresh.rev !== room.rev || offline || force) {
        offline = false;
        if (!room.locked && fresh.locked) window.scrollTo(0, 0);
        openRoom(fresh);
      }
    } catch (e) {
      if (token !== epoch || r !== room || current !== 'room') return;
      if (['missing', 'access', 'expired'].includes(e.message)) {
        lastError = e.message;
        current = 'failed';
        render();
      } else {
        offline = true;
        if ($('#conn')) $('#conn').hidden = false;
      }
    }
  }
  setInterval(() => refresh(), 2800);
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) refresh(true);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    if (current === 'home' && signed && !dialog.open && !busy) {
      const id = epoch;
      request('/api/home')
        .then((h) => {
          if (id !== epoch || current !== 'home' || dialog.open || busy) return;
          if (!h.signed) {
            route();
            return;
          }
          if (h.inbox?.code !== inbox?.code) {
            inbox = h.inbox || null;
            homePage();
          }
        })
        .catch(() => {});
    } else refresh();
  });
  window.addEventListener('popstate', () => route());
  document.addEventListener('paste', (e) => {
    if (current !== 'create' || e.target.dataset.field !== 'pay') return;
    const text = e.clipboardData?.getData('text/plain');
    if (!text) return;
    try {
      const parsed = C.payment(text);
      if (!parsed) return;
      e.preventDefault();
      draft.pay = parsed;
      e.target.value = parsed;
    } catch {
      /* allow normal entry and validate it before saving */
    }
  });
  document.addEventListener('input', (e) => {
    const key = e.target.dataset.field;
    if (key && current === 'create') {
      if (
        key === 'expectedSubtotal' ||
        key === 'expected' ||
        key.startsWith('items.') ||
        key.startsWith('fees.')
      )
        invalidateReview();
      let obj = draft;
      const path = key.split('.');
      while (path.length > 1) obj = obj[path.shift()];
      obj[path[0]] = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
      sumDraft();
      if ($('#main .error')) $('#main .error').textContent = '';
    }
    if (e.target.id === 'receiptText') parseHint();
  });
  document.addEventListener('change', (e) => {
    if (e.target.id === 'viewAs' && demo) {
      activeId = Number(e.target.value);
      openRoom(C.project(demo, activeId));
      window.scrollTo(0, 0);
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing) return;
    const actions = { newName: dialog.open ? 'addPerson' : 'join' };
    if (actions[e.target.id]) {
      e.preventDefault();
      document.querySelector('[data-do="' + actions[e.target.id] + '"]')?.click();
    } else if (e.target.dataset.field?.endsWith('.amount') && current === 'create') {
      e.preventDefault();
      $('[data-do=addItem]').click();
    }
  });
  async function handle(b) {
    const action = b.dataset.do,
      i = Number(b.dataset.i);
    switch (action) {
      case 'close':
        close();
        return;
      case 'language':
        ar = !ar;
        safeStorage.set('language', ar ? 'ar' : 'en');
        render();
        return;
      case 'home':
        gotoPath('/');
        return route();
      case 'retry':
        return route();
      case 'help':
        help();
        return;
      case 'filter':
        filter = b.dataset.key;
        homePage();
        return;
      case 'open':
        gotoPath('/#b=' + b.dataset.key);
        return route();
      case 'manual':
        startEditor();
        return;
      case 'sampleNew':
        startEditor();
        textReview(sampleText());
        return;
      case 'demo':
        if (location.hash) gotoPath('/');
        invite = '';
        startDemo();
        return;
      case 'back':
        if (draft.edit) {
          openRoom(room);
          refresh();
          window.scrollTo(0, 0);
        } else {
          gotoPath('/');
          await route();
        }
        return;
      case 'edit':
        if (room.people.some(C.reserved)) throw Error('submitted');
        close();
        startEditor(true);
        return;
      case 'paste':
        textReview();
        return;
      case 'fillText':
        $('#receiptText').value = sampleText();
        parseHint();
        return;
      case 'applyText':
        useText();
        return;
      case 'scanNew':
      case 'scan':
        close();
        scanMenu();
        return;
      case 'pickDevice':
      case 'pickCloud':
        photoMode = action === 'pickCloud' ? 'cloud' : 'device';
        choosePhoto();
        return;
      case 'copyPrompt':
        return copy(promptText);
      case 'chatImport':
        close();
        chatImport();
        return;
      case 'useChat':
        adoptReceipt(SofraImport.parse($('#chatText').value, C), 'chat');
        return;
      case 'checkInbox': {
        const h = await request('/api/home');
        inbox = h.inbox || null;
        if (!inbox) {
          $('#modal .error').textContent = t(
            'No draft yet. Send your receipt in ChatGPT or paste a result here.',
            'مفيش مسودة لسه. ابعت الفاتورة في ChatGPT أو الصق النتيجة هنا.',
          );
          return;
        }
        adoptReceipt(inbox.receipt, 'chat', inbox.code);
        return;
      }
      case 'reviewInbox':
        if (inbox) adoptReceipt(inbox.receipt, 'chat', inbox.code);
        return;
      case 'discardAsk':
        modal(
          t('Dismiss draft?', 'إزالة المسودة؟'),
          '<p>' +
            t(
              'Only this receipt draft will be removed. Saved bills stay as they are.',
              'هيتم حذف المسودة دي بس. الفواتير المحفوظة هتفضل زي ما هي.',
            ) +
            '</p>' +
            button('discardChat', t('Dismiss draft', 'إزالة المسودة'), 'trash-2', 'btn light full'),
        );
        return;
      case 'discardChat':
        if (inbox) {
          await request('/api/dismiss', { code: inbox.code });
          inbox = null;
        }
        close();
        homePage();
        return;
      case 'turnImage':
        turns = (turns + 3) % 4;
        readPhoto();
        return;
      case 'altReading': {
        const alt = scanReport?.other;
        if (!alt) return;
        scanReport = {
          ...scanReport,
          other: scanReport.chosen,
          chosen: alt,
          rows: alt.d.items.map((_, i) => i),
        };
        textReview(alt.text, true, alt.raw);
        return;
      }
      case 'rescan':
        scanType = $('#scanLang').value;
        readPhoto();
        return;
      case 'addItem':
        C.need(draft.items.length < 100, 'items');
        draft.items.push(newItem());
        $('#itemRows').insertAdjacentHTML('beforeend', itemRow(draft.items.at(-1), draft.items.length - 1));
        $('#itemRows .item-row:last-child input').focus();
        return;
      case 'removeItem':
        invalidateReview();
        draft.items.splice(i, 1);
        if (!draft.items.length) draft.items.push(newItem());
        $('#itemRows').innerHTML = each(draft.items, itemRow);
        sumDraft();
        return;
      case 'shareItem':
        invalidateReview();
        draft.items[i].shared = !draft.items[i].shared;
        b.closest('.item-row').outerHTML = itemRow(draft.items[i], i);
        sumDraft();
        if (draft.items[i].shared) notify(helpSplit());
        return;
      case 'mode':
        draft.mode = b.dataset.key;
        editor();
        return;
      case 'save':
      case 'acceptTotal':
        return saveBill(action === 'acceptTotal');
      case 'share':
        inviteModal();
        return;
      case 'seatCopy':
        return copy(fullLink(byId(i)));
      case 'seatSend':
        try {
          await navigator.share({
            title: room.title,
            text: room.title + ' · ' + byId(i).name,
            url: fullLink(byId(i)),
          });
        } catch (e) {
          if (e.name !== 'AbortError') await copy(fullLink(byId(i)));
        }
        return;
      case 'renewPrompt':
        modalRev = room.rev;
        return modal(
          t('Replace all invitations?', 'تجديد كل الدعوات؟'),
          '<p>' +
            t(
              'All previous links will stop working. Send the new links to guests who still need access. Their picks and payments stay saved.',
              'كل الروابط القديمة هتتوقف. ابعت الروابط الجديدة للمشاركين. كل الاختيارات والمدفوعات محفوظة.',
            ) +
            '</p>' +
            button('renew', t('Create new links', 'إنشاء روابط جديدة'), 'refresh-cw', 'btn primary full') +
            button('close', t('Cancel', 'إلغاء'), 'x', 'btn light full'),
        );
      case 'renew':
        return update({ action, rev: modalRev });
      case 'paymentFilter':
        payFilter = b.dataset.key;
        roomPage();
        return;
      case 'remind': {
        const p = byId(i),
          amount = Number(b.dataset.amount);
        const text =
          t('Hi ', 'أهلاً ') +
          p.name +
          t(', your share of ', '، نصيبك من ') +
          room.title +
          t(' is EGP ', ' هو ') +
          plain(amount) +
          t('. Please send it when you can. Thank you!', ' جنيه. من فضلك ابعته لما تقدر. شكراً!') +
          (room.pay && !demo ? '\nInstaPay · ' + room.pay : '') +
          (p.seat && room.expires > Date.now() ? '\n' + fullLink(p) : '');
        return copy(text);
      }
      case 'copy':
        return copy(fullLink());
      case 'copyAddress':
        return copy(room.pay);
      case 'copyAmount':
        return copy(plain(C.calc(room).people.find((p) => p.id === myId()).payNow));
      case 'native':
        try {
          await navigator.share({ title: room.title, text: room.title, url: fullLink() });
        } catch (e) {
          if (e.name !== 'AbortError') await copy(fullLink());
        }
        return;
      case 'summary':
        summary();
        return;
      case 'copySummary':
        return copy($('#summaryText').value);
      case 'manage':
        manage();
        return;
      case 'add':
        modal(
          t('Add a colleague', 'إضافة زميل'),
          '<p>' +
            t(
              'Create a personal link so your colleague can go straight to their own items.',
              'اكتب اسم زميلك عشان يفتح اللينك الشخصي ويختار على طول.',
            ) +
            '</p>' +
            personForm(false),
        );
        return;
      case 'join':
      case 'addPerson':
        return update({
          action: action === 'join' ? 'join' : 'add',
          name: $('#newName').value,
          color: (room.invite ? room.count : room.people.length) % 6,
        });
      case 'delta':
        return update({
          action: 'change',
          id: activeId,
          item: i,
          delta: Number(b.dataset.d),
          previous: byId(activeId).counts[i],
        });
      case 'ready':
        return update({
          action: 'ready',
          id: activeId,
          value: !byId(activeId).ready,
          previous: JSON.stringify(byId(activeId).counts),
        });
      case 'self':
        activeId = myId();
        roomPage();
        return;
      case 'person':
        personMenu(i);
        return;
      case 'selectPerson':
        close();
        activeId = i;
        roomPage();
        window.scrollTo(0, 0);
        return;
      case 'removePerson':
        modal(
          t('Remove this person?', 'حذف الشخص؟'),
          '<p>' +
            named(byId(i).name) +
            t(
              ' will lose their selections. The food will be available to pick again.',
              ' هيفقد اختياراته. الأصناف هتبقى متاحة للاختيار من جديد.',
            ) +
            '</p>' +
            button(
              'remove',
              t('Remove person', 'حذف الشخص'),
              'trash-2',
              'btn red full',
              'data-i="' + i + '"',
            ),
        );
        return;
      case 'remove':
        return update({ action, id: i, rev: modalRev });
      case 'scrollSummary':
        $('.mobile-amount .personal')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      case 'review':
        review();
        return;
      case 'lock':
      case 'unlock':
      case 'delete':
        return update({ action, rev: modalRev });
      case 'deletePrompt':
        modalRev = room.rev;
        modal(
          t('Delete this bill?', 'حذف الفاتورة؟'),
          '<p>' +
            t(
              'Permanently remove this bill and all its payment records from the server for everyone.',
              'الحذف نهائي لكل المشاركين ويشمل سجلات الدفع.',
            ) +
            '</p>' +
            button('delete', t('Delete permanently', 'حذف نهائي'), 'trash-2', 'btn red full') +
            button('close', t('Cancel', 'إلغاء'), '', 'btn light full'),
        );
        return;
      case 'unlockPrompt':
        modalRev = room.rev;
        modal(
          t('Reopen the bill?', 'فتح الفاتورة للتعديل؟'),
          '<p>' +
            t(
              'Amounts can change again. Make sure nobody has already sent a payment.',
              'المبالغ ممكن تتغيّر. تأكد إن محدش حوّل فلوس بالفعل.',
            ) +
            '</p>' +
            button('unlock', t('Reopen bill', 'افتح الفاتورة'), 'lock-open', 'btn primary full'),
        );
        return;
      case 'openPay':
        return sendAndOpen(b);
      case 'releaseAsk':
        return modal(
          t('Cancel unpaid request?', 'إلغاء الطلب غير المدفوع؟'),
          '<p>' +
            t(
              'Only continue if no transfer was made. This clears the InstaPay tap and keeps your item choices.',
              'كمّل بس لو مفيش تحويل حصل. هيتلغي تسجيل فتح إنستاباي والاختيارات هتفضل محفوظة.',
            ) +
            '</p>' +
            button(
              'release',
              t('No money sent · Clear', 'لم يتم التحويل · إلغاء'),
              'rotate-ccw',
              'btn light full',
              'data-i="' + i + '" data-stamp="' + byId(i).checkout.at + '"',
            ) +
            button('close', t('Keep request', 'احتفظ بالطلب'), 'check', 'btn primary full'),
        );
      case 'release':
        return update({ action, id: i, stamp: Number(b.dataset.stamp) });
      case 'report':
        modal(
          t('Report a payment?', 'تسجيل الدفع؟'),
          '<p>' +
            t(
              'Only continue if you already paid. This button does not send money.',
              'كمّل بس لو دفعت بالفعل. الزر ده مش بيحول فلوس.',
            ) +
            '</p>' +
            button('sent', t('Yes, I paid', 'أيوه دفعت'), 'check', 'btn primary full'),
        );
        return;
      case 'sent':
        return update({
          action: 'report',
          previous: byId(myId()).payment,
          stamp: byId(myId()).checkout?.at || 0,
        });
      case 'paidMenu':
        paymentMenu(i);
        return;
      case 'confirm':
      case 'reset':
        return update({
          action,
          id: i,
          previous: b.dataset.state,
          amount: Number(b.dataset.amount),
          stamp: Number(b.dataset.stamp),
        });
    }
  }
  document.addEventListener('click', async (e) => {
    const b = e.target.closest('button[data-do]');
    if (!b || b.disabled) return;
    if (busy) {
      if (b.dataset.do === 'openPay')
        notify(
          t('Saving the last selection. Tap again in a moment.', 'بنحفظ آخر اختيار. اضغط تاني بعد لحظة.'),
        );
      return;
    }
    busy = true;
    try {
      await handle(b);
    } catch (err) {
      if (
        ['changed', 'taken', 'locked', 'joined', 'hasPaid', 'submitted', 'checkTransfer'].includes(
          err.message,
        ) &&
        current === 'room'
      ) {
        close();
        await refresh(true);
      }
      if (err.message === 'changed' && current === 'create' && draft.edit) {
        const fresh = await request('/api/bills/' + room.code);
        room = fresh;
        if (!fresh.locked && fresh.edition === draft.edition) draft.rev = fresh.rev;
        else {
          openRoom(fresh);
          notify(translated('changed'), true);
          return;
        }
      }
      displayError(err);
    } finally {
      busy = false;
    }
  });
  route();
})();
