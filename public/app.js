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
    proofs = [],
    people = [],
    loose = [],
    dish = null,
    payKey = '',
    payKind = 'cash',
    queued = [],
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
          t('Sign in', 'دخول') +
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
    ordering: t('Ordering', 'بنجمع الطلبات'),
    matching: t('Checking prices', 'مراجعة الأسعار'),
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
      title: t('Enter a name.', 'اكتب الاسم.'),
      name: t('Enter a name.', 'اكتب الاسم.'),
      dish: t('Enter the dish and a quantity from 1 to 99.', 'اكتب الصنف والعدد من ١ لـ ٩٩.'),
      items: t(
        'Add at least one priced item. Check names, quantities and line totals.',
        'أضف صنف بسعر وتأكد من الاسم والكمية وإجمالي كل صنف.',
      ),
      fees: t('Enter valid charges in EGP.', 'راجع قيمة المصاريف بالجنيه.'),
      amount: t('Enter an amount above zero.', 'اكتب مبلغ أكبر من صفر.'),
      pay: t(
        'Use an InstaPay share link from ipn.eg, an address ending in @instapay or leave it blank.',
        'استخدم رابط إنستاباي من ipn.eg أو عنوان ينتهي بـ @instapay أو اتركه فارغاً.',
      ),
      discount: t('Discount cannot exceed food cost.', 'الخصم أكبر من ثمن الأكل.'),
      duplicate: t(
        'That name is taken. If it’s you, ask the host for your personal link. Otherwise add a last initial.',
        'الاسم مستخدم. لو ده أنت، اطلب رابطك الشخصي من المنظم. لو لأ، أضف حرف من اسم العائلة.',
      ),
      deadline: t('Choose a later time.', 'اختار وقت بعد كده.'),
      closed: t('Ordering is closed. Ask the host to reopen it.', 'الطلب اتقفل. اطلب من المنظم يفتحه تاني.'),
      noOrders: t('Nobody has ordered yet.', 'لسه محدش طلب.'),
      changed: t(
        'Something changed. Review the latest numbers and try again.',
        'في حاجة اتغيرت. راجع الأرقام الجديدة وحاول تاني.',
      ),
      busy: t('Many people are saving right now. Try again.', 'ناس كتير بتحفظ دلوقتي. حاول تاني.'),
      taken: t(
        'That portion was just taken. Check the new quantities.',
        'حد اختار الجزء ده قبلك. راجع الكميات.',
      ),
      locked: t('The host has finalized this bill.', 'المنظم ثبّت الحساب.'),
      unclaimed: t('Assign every item before finalizing.', 'وزّع كل الأصناف قبل تثبيت الحساب.'),
      unmatched: t('Resolve the orders that need you first.', 'راجع الطلبات اللي محتاجاك الأول.'),
      inUse: t(
        'Release the selected item first, or keep its split type and enough portions.',
        'ألغِ اختيار الصنف الأول أو احتفظ بنوع التقسيم والكمية المطلوبة.',
      ),
      hasPayments: t(
        'This person has payments recorded, so they stay on the bill.',
        'الشخص ده ليه مدفوعات مسجلة، فلازم يفضل في الفاتورة.',
      ),
      keepRecord: t(
        'Payments are recorded here, so it can be archived but not deleted.',
        'في مدفوعات مسجلة هنا، فممكن تتنقل للأرشيف بس مش تتحذف.',
      ),
      linkFirst: t(
        'Link this person to your contacts first, so the credit follows them.',
        'اربط الشخص ده بجهات اتصالك الأول عشان الرصيد يفضل باسمه.',
      ),
      linked: t('Someone else here is linked to that contact.', 'حد تاني هنا مربوط بنفس الشخص.'),
      creditLinked: t(
        'Cancel this person’s credit entries before changing the contact.',
        'ألغِ قيود الرصيد للشخص ده قبل تغيير الربط.',
      ),
      noCredit: t('No credit left to use.', 'مفيش رصيد متبقي.'),
      creditSpent: t('This credit was already used in another order.', 'الرصيد ده اتستخدم في طلب تاني.'),
      badImport: t(
        'Use one item per line, like 2|Tea|30. Copy the request for the full format.',
        'اكتب كل صنف في سطر زي 2|شاي|30. انسخ الطلب للشكل الكامل.',
      ),
      reviewReceipt: t(
        'Check your items and correct the difference against the receipt.',
        'راجع الأصناف وصحح الفرق عن الفاتورة.',
      ),
      crowded: t('This has reached its limit.', 'وصلنا للحد الأقصى.'),
      cookies: t('Allow site storage and refresh before joining.', 'اسمح بحفظ بيانات الموقع وحدّث الصفحة.'),
      missing: t(
        'This link doesn’t work. Ask the host for a new one.',
        'الرابط مش شغال. اطلب رابط جديد من المنظم.',
      ),
      forbidden: t('This device does not have permission.', 'الجهاز ده مش عنده صلاحية.'),
      access: t('Sign in as the host first.', 'سجّل الدخول كمنظم الأول.'),
      expired: t('This link has expired. Ask the host to extend it.', 'الرابط انتهى. اطلب من المنظم يمده.'),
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
          : button('home', t('My orders', 'طلباتي'), 'receipt-text', 'btn simple history')) +
      language() +
      helpButton() +
      '</div></div>';
  }
  function render() {
    top();
    if (current === 'home') homePage();
    if (current === 'create') editor();
    if (current === 'room') {
      if (room.invite) invitation();
      else if (room.stage === 'order') orderPage();
      else if (room.stage === 'match' && !room.locked) {
        if (isHost()) matchPage();
        else waitPage();
      } else roomPage();
    }
    if (current === 'failed') failure();
    if (current === 'loading') main.innerHTML = '<div class="loading"></div>';
  }
  function help() {
    modal(
      t('How Sofra works', 'إزاي تستخدم سفرة'),
      '<div class="steps">' +
        each(
          [
            [
              'qr-code',
              t('Collect the order', 'اجمع الطلب'),
              t(
                'Start an order, share one link and everyone adds what they want. No prices needed.',
                'ابدأ طلب وشارك رابط واحد، وكل واحد يكتب عايز إيه. من غير أسعار.',
              ),
            ],
            [
              'smartphone',
              t('Order from any app', 'اطلب من أي تطبيق'),
              t(
                'Copy the combined list and order from Talabat, Breadfast or the restaurant.',
                'انسخ القايمة المجمّعة واطلب من طلبات أو بريدفاست أو المطعم.',
              ),
            ],
            [
              'scan-line',
              t('Add the real prices', 'أضف الأسعار الحقيقية'),
              t(
                'Add the checkout. Sofra matches it to the orders and you approve the result.',
                'أضف تفاصيل الدفع. سفرة بتطابقها مع الطلبات وأنت بتوافق على النتيجة.',
              ),
            ],
            [
              'hand-coins',
              t('Collect the money', 'حصّل الفلوس'),
              t(
                'Guests enter what they paid and it counts right away. You can add cash or cancel a wrong entry.',
                'كل واحد بيكتب دفع كام وبيتحسب على طول. تقدر تضيف كاش أو تلغي تسجيل غلط.',
              ),
            ],
          ],
          ([i, a, b]) =>
            '<div><div class="well">' +
            icon(i, 22) +
            '</div><div><b>' +
            a +
            '</b><p>' +
            b +
            '</p></div></div>',
        ) +
        '</div>' +
        button('demo', t('Try a sample order', 'جرّب طلب مثال'), 'receipt-text', 'btn primary full'),
    );
  }
  function homePage() {
    document.title = 'Sofra';
    const shown = historyBills.filter((b) =>
      filter === 'archived'
        ? b.archived
        : !b.archived && (filter === 'all' || (filter === 'open' ? !b.locked : b.status === filter)),
    );
    const labels = {
      all: t('All', 'الكل'),
      open: t('Active', 'مفتوح'),
      collecting: titles().collecting,
      settled: titles().settled,
      archived: t('Archived', 'الأرشيف'),
    };
    main.innerHTML =
      '<div class="wrap home"><section class="hero"><div class="hero-copy"><h1>' +
      t('Order together<span>.</span>', 'نطلب سوا<span>؟</span>') +
      '</h1><p>' +
      t(
        'Collect everyone’s order, split the real price and see who paid.',
        'اجمع طلبات الكل، قسّم السعر الحقيقي، وشوف مين دفع.',
      ) +
      '</p><div class="actions">' +
      button('newRound', t('Start an order', 'ابدأ طلب'), 'utensils', 'btn primary big') +
      button('newBill', t('Split a receipt', 'قسّم فاتورة'), 'receipt-text', 'btn light big') +
      '</div></div><img class="drawing" src="/breakfast.svg" alt=""></section>' +
      peopleShelf() +
      '<section class="shelf"><div class="section-head"><h2>' +
      t('My orders', 'طلباتي') +
      '</h2>' +
      (historyBills.length
        ? '<div class="actions filters">' +
          each(['all', 'open', 'collecting', 'settled', 'archived'], (key) =>
            key === 'archived' && !historyBills.some((b) => b.archived)
              ? ''
              : button(
                  'filter',
                  labels[key],
                  '',
                  'btn ' + (filter === key ? 'active' : ''),
                  'data-key="' + key + '"',
                ),
          ) +
          '</div>'
        : '') +
      '</div><div class="bill-list">' +
      (historyBills.length
        ? each(shown, listBill) || '<p class="empty">' + t('Nothing in this view.', 'مفيش حاجة هنا.') + '</p>'
        : exampleCard()) +
      '</div></section><div class="foot">' +
      icon('shield-check', 17) +
      t('Guests see the orders. Only you see who paid.', 'الكل بيشوف الطلبات. أنت بس اللي بتشوف مين دفع.') +
      '</div></div>';
  }
  function peopleShelf() {
    const list = people.filter((p) => p.owes || p.credit);
    if (!list.length && !loose.length) return '';
    const total = [...list.map((p) => p.owes), ...loose.map((x) => x.balance)].reduce(
      (n, x) => n + Math.max(0, x),
      0,
    );
    const theirs = (n) =>
      n < 0 ? '<small class="orange">' + t('You owe them', 'ليهم عندك') + '</small>' : '';
    return (
      '<section class="shelf"><div class="section-head"><h2>' +
      t('Who owes you', 'مين عليه فلوس') +
      '</h2><b>' +
      amt(total) +
      '</b></div><div class="box balances">' +
      each(
        [...list].sort((a, b) => b.owes - a.owes),
        (p) =>
          '<div class="person"><div class="list-copy"><b>' +
          named(p.name) +
          '</b><small>' +
          each(p.rounds.slice(0, 3), (x, i) => (i ? ' · ' : '') + named(x.title) + ' ' + price(x.balance)) +
          (p.rounds.length > 3 ? ' · +' + (p.rounds.length - 3) : '') +
          (p.credit ? ' <span class="green">' + t('Credit ', 'رصيد ') + price(p.credit) + '</span>' : '') +
          '</small></div><b class="push">' +
          theirs(p.owes) +
          amt(Math.abs(p.owes)) +
          '</b>' +
          tool('contactMenu', t('Details for ', 'تفاصيل ') + p.name, 'ellipsis', 'data-key="' + p.id + '"') +
          '</div>',
      ) +
      each(
        loose,
        (x) =>
          '<div class="person"><div class="list-copy"><b>' +
          named(x.name) +
          '</b><small>' +
          named(x.title) +
          ' · ' +
          t('not linked to a contact', 'مش مربوط بجهة اتصال') +
          '</small></div><b class="push">' +
          theirs(x.balance) +
          amt(Math.abs(x.balance)) +
          '</b>' +
          tool('open', t('Open ', 'افتح ') + x.title, 'chevron-right', 'data-key="' + x.code + '"') +
          '</div>',
      ) +
      '</div></section>'
    );
  }
  function contactMenu(id) {
    const p = people.find((x) => x.id === id);
    modal(
      named(p.name),
      each(p.rounds, (x) =>
        row(
          '<button type="button" class="link" data-do="open" data-key="' +
            x.code +
            '">' +
            named(x.title) +
            ' · ' +
            dateLabel(x.created) +
            '</button>',
          amt(x.balance),
        ),
      ) +
        (p.credit ? row(t('Credit with you', 'رصيد عندك'), amt(p.credit)) : '') +
        row(t('Owes you', 'عليه'), amt(p.owes), 'grand') +
        (p.owes > 0
          ? button(
              'remindContact',
              t('Copy a reminder', 'انسخ تذكير'),
              'copy',
              'btn primary full',
              'data-key="' + id + '"',
            )
          : '') +
        '<div class="rename">' +
        field(
          t('Name', 'الاسم'),
          '<input id="contactName" dir="auto" maxlength="36" value="' + esc(p.name) + '">',
        ) +
        button('renameContact', t('Save name', 'احفظ الاسم'), '', 'btn light', 'data-key="' + id + '"') +
        '</div>',
    );
  }
  function exampleCard() {
    return (
      '<button type="button" class="bill-card sample" data-do="demo"><span class="well yellow">' +
      icon('coffee', 28) +
      '</span><span class="list-copy"><span class="line"><b>' +
      t('Office breakfast', 'فطار المكتب') +
      '</b><span class="pill gold">' +
      t('Sample', 'مثال') +
      '</span></span><span class="subtle">' +
      t('Try the whole flow. Nothing is saved.', 'جرّب الخطوات كلها. مفيش حاجة بتتحفظ.') +
      '</span></span><span class="push avatars">' +
      each(names, (name, color) => avatar({ name, color })) +
      '</span><span class="sample-action">' +
      t('Try it', 'جرّب') +
      icon('chevron-right', 19) +
      '</span></button>'
    );
  }
  function listBill(b) {
    return (
      '<button type="button" class="bill-card" data-do="open" data-key="' +
      b.code +
      '"><span class="well ' +
      (b.status === 'settled' ? '' : 'yellow') +
      '">' +
      icon(b.status === 'settled' ? 'circle-check' : b.stage === 'open' ? 'receipt-text' : 'utensils', 26) +
      '</span><span class="list-copy"><span class="line"><b>' +
      named(b.title) +
      '</b><span class="pill ' +
      b.status +
      '">' +
      titles()[b.status] +
      '</span></span><span class="subtle">' +
      dateLabel(b.created) +
      (b.app ? ' · ' + named(b.app) : '') +
      ' · ' +
      b.count +
      t(b.count === 1 ? ' person' : ' people', ' أفراد') +
      (b.locked
        ? '<span class="bill-progress">' +
          b.paidCount +
          ' / ' +
          b.owing +
          t(' paid', ' دفعوا') +
          (b.outstanding ? ' · ' + amt(b.outstanding) + t(' left', ' متبقي') : '') +
          (b.extra ? ' · ' + amt(b.extra) + t(' extra', ' زيادة') : '') +
          '</span>'
        : '') +
      '</span></span><span class="push avatars">' +
      each(b.people, avatar) +
      '</span><span class="tot-col">' +
      (b.stage === 'order' ? '' : amt(b.total) + '<small>' + t('Total', 'الإجمالي') + '</small>') +
      '</span>' +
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
      button('home', t('My orders', 'طلباتي'), 'receipt-text', 'btn light') +
      '</div></section>';
  }
  function clearReceipt() {
    for (const url of proofs) URL.revokeObjectURL(url);
    proofs = [];
  }
  function openRoom(r) {
    clearReceipt();
    room = r;
    current = 'room';
    if (!r.invite && !byId(activeId)) activeId = r.me;
    if (room.locked) activeId = r.me;
    wasClosed = !r.invite && C.closed(r);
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
    dish = newDish();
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
          device = C.freshId();
          safeStorage.set(key, device);
        }
      } else {
        await loadHome();
        if (id !== epoch) return;
        if (!signed && code) throw Error('access');
      }
      if (code) {
        const r = await request('/api/bills/' + code);
        if (id !== epoch) return;
        openRoom(r);
        return;
      }
      current = 'home';
      render();
      const auth = location.hash.match(/^#auth=(\w+)$/)?.[1];
      if (auth) {
        gotoPath('/', true);
        modal(
          t('Could not sign in', 'تعذر تسجيل الدخول'),
          '<p>' +
            (auth === 'denied'
              ? t(
                  'That Google account isn’t on the approved list. Ask the owner to add your email.',
                  'حساب جوجل ده مش في القايمة المسموح بيها. اطلب من صاحب الموقع يضيف إيميلك.',
                )
              : auth === 'setup'
                ? t(
                    'Google sign-in isn’t set up on this site yet. See the setup guide.',
                    'تسجيل الدخول بجوجل لسه مش متظبط. راجع دليل الإعداد.',
                  )
                : t('Google sign-in didn’t finish. Try again.', 'تسجيل الدخول ماكملش. حاول تاني.')) +
            '</p>' +
            button('close', t('OK', 'تمام'), 'check', 'btn primary full'),
        );
        return;
      }
      if (signed) {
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
    } catch (e) {
      if (id === epoch) {
        lastError = e.message;
        current = 'failed';
        render();
      }
    }
  }
  async function loadHome() {
    const h = await request('/api/home');
    historyBills = h.bills;
    people = h.people;
    loose = h.loose;
    cloudEnabled = !!h.scan;
    signed = h.signed;
    login = signed ? '' : '/auth/login';
    logout = signed ? '/auth/logout' : '';
  }
  function startDemo(data) {
    epoch++;
    close();
    activeId = 0;
    offline = false;
    dish = newDish();
    if (data) {
      demo = C.create('DEMO000001', data, 'demo');
      demo.pay = '';
    } else {
      demo = C.createRound(
        'DEMO000001',
        { name: names[0], title: t('Office breakfast', 'فطار المكتب'), app: 'Talabat', closes: null },
        'demo',
      );
      names.slice(1).forEach((name) => C.act(demo, 0, { action: 'add', name }));
      const foul = t('Foul', 'فول');
      [
        [0, foul, 2],
        [1, foul, 1, t('no onions', 'من غير بصل')],
        [1, t('Mint tea', 'شاي بالنعناع'), 1],
        [2, t('Taameya', 'طعمية'), 1],
        [3, t('Omelette', 'أومليت'), 1],
      ].forEach(([id, name, qty, note]) =>
        C.act(demo, 0, { action: 'order', id, key: C.freshId(), name, qty, note }),
      );
    }
    openRoom(C.project(demo, 0));
    window.scrollTo(0, 0);
  }
  const demoCheckout = () => ({
    items: [
      [t('Foul sandwich', 'ساندوتش فول'), 3, 9000],
      [t('Taameya sandwich', 'ساندوتش طعمية'), 1, 3500],
      [t('Mint tea', 'شاي بالنعناع'), 1, 1500],
      [t('Fries', 'بطاطس'), 1, 3000],
    ].map(([name, qty, amount]) => ({ name, qty, amount, shared: false })),
    fees: { delivery: 3000, service: 0, tax: 0, discount: 2000 },
  });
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
  // mode: '' for a new bill, 'edit' to correct prices, 'checkout' to price an order round.
  function startEditor(mode = '') {
    epoch++;
    const b = mode ? room : null;
    const known = mode === 'edit' ? room : mode === 'checkout' && demo ? demoCheckout() : null;
    draft = {
      edit: mode,
      rev: b?.rev,
      edition: b?.edition,
      title: b?.title ?? '',
      name: b?.people[0].name ?? safeStorage.get('name') ?? '',
      pay: b?.pay ?? safeStorage.get('pay') ?? '',
      remember: !!safeStorage.get('name'),
      names: '',
      items: known ? known.items.map((it, i) => itemOf(it, mode === 'edit' ? i : null)) : [newItem()],
      mode: b?.mode || 'equal',
      expected: '',
      scanned: false,
      checked: false,
      fees: Object.fromEntries(C.feeKeys.map((k) => [k, known?.fees[k] ? nstr(known.fees[k]) : ''])),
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
    const pricing = e === 'checkout';
    const title = pricing
      ? t('Checkout prices', 'أسعار الدفع')
      : e
        ? t('Edit bill', 'عدّل الفاتورة')
        : t('New bill', 'فاتورة جديدة');
    document.title = title + ' · Sofra';
    main.innerHTML =
      '<div class="wrap subpage"><div class="page-top"><div class="actions">' +
      tool('back', t('Back', 'رجوع'), 'chevron-left', '', 'tool framed') +
      '<h1>' +
      title +
      '</h1></div><div class="actions">' +
      button('scan', t('Read a photo', 'اقرأ صورة'), 'scan-line', 'btn light') +
      button('paste', t('Paste text', 'الصق نص'), 'clipboard-paste', 'btn light') +
      '</div></div>' +
      '<div class="layout"><div class="stack">' +
      (e
        ? ''
        : '<section class="box fields">' +
          field(
            t('Restaurant or name', 'المطعم أو الاسم'),
            inp('title', draft.title, t('e.g. Office lunch', 'مثلاً غدا المكتب'), 'maxlength="70"'),
          ) +
          field(
            t('Your name', 'اسمك'),
            inp('name', draft.name, t('e.g. Omar', 'مثلاً عمر'), 'maxlength="36" autocomplete="given-name"'),
          ) +
          '</section>') +
      receiptBanner() +
      (draft.scanned && proofs.length
        ? '<details class="box photo scan-proof"><summary>' +
          t('Compare with the original', 'قارن بالصورة الأصلية') +
          '</summary>' +
          each(proofs, (url) => '<img class="thumbnail" src="' + esc(url) + '" alt="">') +
          '</details>'
        : '') +
      '<section class="box" id="items"><div class="section-head"><h2>' +
      (pricing ? t('What you were charged', 'اللي اتحاسبت عليه') : t('Order items', 'الأصناف')) +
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
      (!demo && !pricing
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
        pricing
          ? t('Match to orders', 'طابق مع الطلبات')
          : e
            ? t('Save changes', 'حفظ التعديلات')
            : t('Create bill', 'إنشاء فاتورة'),
        e ? 'check' : 'plus',
        'btn primary big full',
      ) +
      '<small class="center">' +
      (pricing
        ? t('You’ll check the matches before anyone sees an amount.', 'هتراجع المطابقة قبل ما حد يشوف مبلغ.')
        : e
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
    if (draft.edit === 'checkout') Object.assign(data, { title: room.title, pay: '' });
    const cfg = C.config(data);
    if (!draft.edit) C.need(C.clean(data.name), 'name');
    const food = cfg.items.reduce((n, x) => n + x.amount, 0),
      expected = C.money(draft.expected),
      total = food + cfg.fees.delivery + cfg.fees.service + cfg.fees.tax - cfg.fees.discount;
    if (draft.scanned) C.need(SofraImport.checks(draft, food, total, C).ok, 'reviewReceipt');
    if (!sure && expected !== null && expected !== total) {
      modal(
        t('Totals differ', 'الإجمالي مختلف'),
        row(t('Printed total', 'الإجمالي المطبوع'), amt(expected)) +
          row(t('Your items and fees', 'الأصناف والمصاريف'), amt(total)) +
          button('close', t('Review items', 'راجع الأصناف'), 'pen-line', 'btn primary full') +
          button('acceptTotal', t('Use my total', 'استخدم إجماليّ'), 'check', 'btn light full'),
      );
      return;
    }
    close();
    if (draft.edit) {
      const r = await post({ action: draft.edit, bill: data, rev: draft.rev });
      openRoom(r);
      window.scrollTo(0, 0);
      return;
    }
    if (!signed) {
      let stored = false;
      try {
        sessionStorage.setItem('sofra:resume', JSON.stringify({ until: Date.now() + 900000, draft }));
        stored = true;
      } catch {}
      askSignIn(
        stored
          ? ''
          : t(
              'Copy your items first. This browser can’t keep a draft.',
              'انسخ الأصناف الأول. المتصفح مش قادر يحفظ المسودة.',
            ),
      );
      return;
    }
    const r = await request('/api/bills', data);
    safeStorage.set('name', draft.remember ? data.name : '');
    safeStorage.set('pay', draft.remember ? cfg.pay : '');
    gotoPath('/#b=' + r.code);
    demo = null;
    activeId = 0;
    openRoom(r);
    window.scrollTo(0, 0);
    inviteModal();
  }
  function askSignIn(note = '') {
    modal(
      t('Sign in to host', 'سجّل الدخول كمنظم'),
      '<p>' +
        t(
          'Only the host signs in, with an approved Google account. Guests just open your link.',
          'المنظم بس بيسجّل دخوله بحساب جوجل مسموح بيه. الباقي بيفتحوا الرابط على طول.',
        ) +
        (note ? '<br>' + note : '') +
        '</p>' +
        signIn('btn primary full'),
    );
  }
  // Order rounds
  const APPS = () => [t('Restaurant app', 'تطبيق المطعم'), 'Talabat', 'Breadfast', 'elmenus'];
  const newDish = () => ({
    name: '',
    qty: '1',
    note: '',
    backup: '',
    key: C.freshId(),
    person: null,
  });
  const optional = () => ' <span class="optional">' + t('Optional', 'اختياري') + '</span>';
  function roundForm(edit = false) {
    if (!edit && !signed) return askSignIn();
    modal(
      edit ? t('Order details', 'تفاصيل الطلب') : t('Start an order', 'ابدأ طلب'),
      field(
        t('Restaurant', 'المطعم'),
        '<input id="rTitle" dir="auto" maxlength="70" value="' + esc(edit ? room.title : '') + '">',
      ) +
        field(
          t('Ordering from', 'هتطلب من') + optional(),
          '<input id="rApp" dir="auto" maxlength="40" list="apps" value="' +
            esc(edit ? room.app : '') +
            '" placeholder="Talabat"><datalist id="apps">' +
            each(APPS(), (a) => '<option value="' + esc(a) + '">') +
            '</datalist>',
          t('You can set this later.', 'ممكن تحدده بعدين.'),
        ) +
        (edit
          ? ''
          : field(t('Close ordering', 'قفل الطلب'), deadlineSelect()) +
            field(
              t('Your name', 'اسمك'),
              '<input id="rName" dir="auto" maxlength="36" value="' +
                esc(safeStorage.get('name') || '') +
                '">',
            )) +
        field(
          'InstaPay' + optional(),
          '<input id="rPay" dir="ltr" maxlength="450" autocomplete="off" autocorrect="off" spellcheck="false" value="' +
            esc(edit ? room.pay : safeStorage.get('pay') || '') +
            '">',
          t(
            'Your ipn.eg link or @instapay address. Leave blank for cash.',
            'رابط ipn.eg أو عنوانك المنتهي بـ ‎@instapay. سيبه فاضي للكاش.',
          ),
        ) +
        (edit || !people.length
          ? ''
          : '<details class="known"><summary>' +
            t('Add people you know', 'أضف ناس تعرفهم') +
            '</summary><div class="chips">' +
            each(
              people,
              (p) =>
                '<label class="chip"><input type="checkbox" name="known" value="' +
                p.id +
                '"><bdi>' +
                esc(p.name) +
                '</bdi></label>',
            ) +
            '</div></details>') +
        button(
          edit ? 'saveInfo' : 'createRound',
          edit ? t('Save', 'احفظ') : t('Create and share', 'أنشئ وشارك'),
          'check',
          'btn primary big full',
        ),
    );
    modalRev = room?.rev;
  }
  const deadlineSelect = () =>
    '<select id="rCloses" class="wide"><option value="">' +
    t('When I close it', 'لما أقفله أنا') +
    '</option>' +
    each(
      [
        [15, t('In 15 minutes', 'بعد ربع ساعة')],
        [30, t('In 30 minutes', 'بعد نص ساعة')],
        [45, t('In 45 minutes', 'بعد ٤٥ دقيقة')],
        [60, t('In 1 hour', 'بعد ساعة')],
        [120, t('In 2 hours', 'بعد ساعتين')],
      ],
      ([m, label]) => '<option value="' + m + '">' + label + '</option>',
    ) +
    '</select>';
  const chosenDeadline = () => {
    const m = Number($('#rCloses')?.value);
    return m ? Date.now() + m * 60000 : null;
  };
  async function createRound() {
    const data = {
      title: $('#rTitle').value,
      app: $('#rApp').value,
      name: $('#rName').value,
      pay: $('#rPay').value,
      closes: chosenDeadline(),
    };
    C.need(C.clean(data.title), 'title');
    const known = [...document.querySelectorAll('[name=known]:checked')].map((x) =>
      people.find((p) => p.id === x.value),
    );
    data.names = known.map((p) => p.name);
    let r = await request('/api/rounds', data);
    safeStorage.set('name', C.clean(data.name));
    safeStorage.set('pay', r.pay);
    gotoPath('/#b=' + r.code);
    demo = null;
    activeId = 0;
    dish = newDish();
    close();
    openRoom(r);
    for (const [i, p] of known.entries()) {
      try {
        r = await post({ action: 'contact', id: i + 1, contact: p.id });
        openRoom(r);
      } catch {}
    }
    window.scrollTo(0, 0);
    inviteModal();
  }
  const clock = (at) =>
    new Date(at).toLocaleTimeString(ar ? 'ar-EG' : 'en-GB', { hour: '2-digit', minute: '2-digit' });
  const statusOf = (c) =>
    room.locked
      ? c.settled
        ? 'settled'
        : 'collecting'
      : { order: 'ordering', match: 'matching', open: 'open' }[room.stage];
  function roomHead(c) {
    const r = room,
      host = isHost(),
      me = byId(myId()),
      status = statusOf(c);
    document.title = r.title + ' · Sofra';
    return (
      (demo ? demoBanner() : '') +
      '<div id="conn" ' +
      (offline ? '' : 'hidden') +
      ' class="note warning">' +
      icon('wifi') +
      t('Offline · Reconnecting to Sofra…', 'الاتصال انقطع. بنحاول نتصل تاني…') +
      '</div><div class="page-top room-head"><div><div class="line"><h1>' +
      named(r.title) +
      '</h1><span class="pill ' +
      status +
      '">' +
      titles()[status] +
      '</span></div><div class="hosted">' +
      avatar(me) +
      '<span>' +
      named(me.name) +
      (host ? t(' · Host', ' · المنظم') : t(' · Hosted by ', ' · تنظيم ') + named(r.people[0].name)) +
      '</span>' +
      (r.app ? '<span class="sep"></span>' + named(r.app) : '') +
      (c.total ? '<span class="sep"></span>' + amt(c.total) : '') +
      '</div></div><div class="actions">' +
      (host ? button('share', t('Invite', 'مشاركة'), 'share-2', 'btn primary') : '') +
      (host ? tool('manage', t('Manage', 'إدارة'), 'ellipsis', '', 'tool framed') : '') +
      '</div></div>'
    );
  }
  function closingNote() {
    const r = room,
      shut = C.closed(r);
    if (r.stage !== 'order') return '';
    return (
      '<div class="note ' +
      (shut ? 'warning' : '') +
      '">' +
      icon(shut ? 'lock' : 'clock-3') +
      '<span>' +
      (shut
        ? t('Ordering is closed.', 'الطلب اتقفل.')
        : r.closes
          ? t('Ordering closes at ', 'الطلب بيقفل الساعة ') + clock(r.closes)
          : t('Ordering is open until the host closes it.', 'الطلب مفتوح لحد ما المنظم يقفله.')) +
      '</span></div>'
    );
  }
  const lineText = (o) =>
    '<span><b dir="ltr">' +
    o.qty +
    ' ×</b> ' +
    named(o.name) +
    (o.note ? '<small>' + named(o.note) + '</small>' : '') +
    (o.backup ? '<small>' + t('Or: ', 'أو: ') + named(o.backup) + '</small>' : '') +
    '</span>';
  function orderLists() {
    const r = room,
      host = isHost(),
      can = r.stage === 'order' && (host || !C.closed(r));
    return (
      closingNote() +
      '<section class="box"><h2>' +
      t('Everyone’s order', 'طلبات الكل') +
      '</h2>' +
      each(r.people, (p) => {
        const mine = r.orders.filter((o) => o.person === p.id);
        const edit = can && (host || p.id === myId());
        return (
          '<div class="diner"><div class="person">' +
          avatar(p) +
          '<div class="list-copy"><div class="line"><b>' +
          named(p.name) +
          '</b>' +
          (p.id === 0 ? hostTag() : '') +
          '</div>' +
          (mine.length ? '' : '<small>' + t('Nothing yet', 'لسه مطلبش') + '</small>') +
          '</div>' +
          (host && p.id
            ? '<span class="push"></span>' +
              tool('person', t('Manage ', 'إدارة ') + p.name, 'ellipsis', 'data-i="' + p.id + '"')
            : '') +
          '</div>' +
          (mine.length
            ? '<div class="dishes">' +
              each(
                mine,
                (o) =>
                  '<div class="dish">' +
                  lineText(o) +
                  (edit
                    ? '<span class="actions">' +
                      tool('editDish', t('Edit ', 'تعديل ') + o.name, 'pencil', 'data-key="' + o.id + '"') +
                      tool('dropDish', t('Remove ', 'حذف ') + o.name, 'x', 'data-key="' + o.id + '"') +
                      '</span>'
                    : can
                      ? button(
                          'sameDish',
                          t('Same for me', 'زيه ليا'),
                          'plus',
                          'btn compact simple',
                          'data-key="' + o.id + '"',
                        )
                      : '') +
                  '</div>',
              ) +
              '</div>'
            : '') +
          '</div>'
        );
      }) +
      '</section>'
    );
  }
  function estimates() {
    const key = C.nameKey(dish.name);
    if (!key || !room.known) return '';
    const hits = room.known.filter((k) => C.likeness(key, k.item) >= 0.9);
    const here = hits.filter((k) => k.app === room.app);
    return each(
      (here.length ? here : hits).slice(0, 3),
      (k, i) =>
        (i ? ' · ' : t('Last time: ', 'آخر مرة: ')) +
        named(k.name) +
        ' ' +
        t('about ', 'حوالي ') +
        amt(k.amount) +
        (k.app ? ' (' + named(k.app) + ')' : ''),
    );
  }
  function dishForm() {
    const host = isHost(),
      editing = room.orders.some((o) => o.id === dish.key);
    if (!host && C.closed(room)) return '';
    const box = (k, label, max, ph, extra = '') =>
      field(
        label,
        '<input data-dish="' +
          k +
          '" dir="auto" maxlength="' +
          max +
          '" autocomplete="off" value="' +
          esc(dish[k]) +
          '" placeholder="' +
          ph +
          '" ' +
          extra +
          '>',
      );
    return (
      '<section class="box" id="dishForm"><h2>' +
      (editing ? t('Edit dish', 'عدّل الصنف') : t('Add what you want', 'اكتب عايز إيه')) +
      '</h2>' +
      (host && room.people.length > 1
        ? field(
            t('For', 'لمين'),
            '<select id="dishFor" class="wide" ' +
              (editing ? 'disabled' : '') +
              '>' +
              each(
                room.people,
                (p) =>
                  '<option value="' +
                  p.id +
                  '" ' +
                  (p.id === (dish.person ?? myId()) ? 'selected' : '') +
                  '>' +
                  esc(p.name) +
                  '</option>',
              ) +
              '</select>',
          )
        : '') +
      '<div class="dish-inputs">' +
      box('name', t('Dish', 'الصنف'), 90, t('e.g. Foul with tahini', 'مثلاً فول بالطحينة'), 'list="known"') +
      box('qty', t('Qty', 'العدد'), 2, '1', 'inputmode="numeric"') +
      '</div><datalist id="known">' +
      each([...new Set((room.known || []).map((k) => k.name))], (n) => '<option value="' + esc(n) + '">') +
      '</datalist><small id="estimate">' +
      estimates() +
      '</small>' +
      box('note', t('Notes', 'ملاحظات') + optional(), 140, t('e.g. no onions', 'مثلاً من غير بصل')) +
      box(
        'backup',
        t('If it’s unavailable', 'لو مش موجود') + optional(),
        90,
        t('A second choice', 'اختيار تاني'),
      ) +
      button(
        'saveDish',
        editing ? t('Save dish', 'احفظ الصنف') : t('Add to order', 'أضف للطلب'),
        editing ? 'check' : 'plus',
        'btn primary full',
      ) +
      (editing ? button('newDish', t('Cancel', 'إلغاء'), '', 'btn simple full') : '') +
      '<div class="error" role="alert"></div></section>'
    );
  }
  // One list to read out or type into the delivery app.
  function combined() {
    const groups = new Map();
    for (const o of room.orders) {
      const k = C.nameKey(o.name),
        g = groups.get(k) || { name: o.name, qty: 0, extras: [] };
      g.qty += o.qty;
      if (o.note || o.backup) g.extras.push(o);
      groups.set(k, g);
    }
    return [...groups.values()];
  }
  const combinedText = () =>
    room.title +
    '\n' +
    each(
      combined(),
      (g) =>
        '\n' +
        g.qty +
        ' × ' +
        g.name +
        each(
          g.extras,
          (o) =>
            '\n   ' +
            byId(o.person).name +
            (o.qty > 1 ? ' (' + o.qty + ')' : '') +
            ': ' +
            [o.note, o.backup && t('or ', 'أو ') + o.backup].filter(Boolean).join(' · '),
        ),
    );
  function orderPanel() {
    const list = combined(),
      shut = C.closed(room);
    return (
      '<section class="box host-panel"><h3>' +
      t('List to order', 'القايمة المجمّعة') +
      '</h3>' +
      (list.length
        ? each(
            list,
            (g) =>
              '<div class="dish"><span><b dir="ltr">' +
              g.qty +
              ' ×</b> ' +
              named(g.name) +
              each(
                g.extras,
                (o) =>
                  '<small>' +
                  named(byId(o.person).name) +
                  ': ' +
                  [o.note && named(o.note), o.backup && t('or ', 'أو ') + named(o.backup)]
                    .filter(Boolean)
                    .join(' · ') +
                  '</small>',
              ) +
              '</span></div>',
          ) + button('copyList', t('Copy list', 'انسخ القايمة'), 'copy', 'btn light full')
        : '<p>' +
          t('Dishes appear here as people add them.', 'الأصناف هتظهر هنا أول ما الناس تضيفها.') +
          '</p>') +
      (shut
        ? button('reopen', t('Reopen ordering', 'افتح الطلب تاني'), 'lock-open', 'btn light full')
        : button('closeNow', t('Close ordering', 'اقفل الطلب'), 'lock', 'btn light full')) +
      button(
        'checkout',
        t('I ordered · Add prices', 'طلبت · أضف الأسعار'),
        'receipt-text',
        'btn primary full',
        list.length ? '' : 'disabled',
      ) +
      '<small>' +
      t('Add prices from the app’s checkout after you order.', 'أضف الأسعار من صفحة الدفع بعد ما تطلب.') +
      '</small></section>'
    );
  }
  function orderPage(quiet = false) {
    const host = isHost();
    // While someone is typing, refresh the lists around the form and leave the form alone.
    if (quiet && $('#orderLists') && !!$('#dishForm') === (host || !C.closed(room))) {
      $('#orderLists').innerHTML = orderLists();
      if ($('#orderPanel')) $('#orderPanel').innerHTML = orderPanel();
      if ($('#guestMoney')) $('#guestMoney').innerHTML = guestMoney();
      return;
    }
    main.innerHTML =
      '<div class="wrap subpage rounds">' +
      roomHead(C.calc(room)) +
      '<div class="layout"><div class="stack">' +
      dishForm() +
      '<div id="orderLists" class="stack">' +
      orderLists() +
      '</div></div><div class="stack sticky">' +
      (host
        ? '<div id="orderPanel">' + orderPanel() + '</div>'
        : '<div id="guestMoney">' + guestMoney() + '</div>') +
      '</div></div></div>';
  }
  function waitPage() {
    main.innerHTML =
      '<div class="wrap subpage rounds">' +
      roomHead(C.calc(room)) +
      '<div class="stack"><div class="note">' +
      icon('clock-3') +
      '<span>' +
      named(room.people[0].name) +
      t(
        ' is adding the real prices. Your amount appears here when it’s final.',
        ' بيضيف الأسعار الحقيقية. نصيبك هيظهر هنا لما يثبت.',
      ) +
      '</span></div>' +
      orderLists() +
      guestMoney() +
      '</div></div>';
  }
  function matchPage() {
    const r = room,
      c = C.calc(r);
    main.innerHTML =
      '<div class="wrap subpage rounds">' +
      roomHead(c) +
      '<div class="layout"><div class="stack">' +
      (r.unmatched.length
        ? '<section class="box needs"><h2>' +
          t('Needs you', 'محتاج مراجعتك') +
          ' <span class="light-num">' +
          r.unmatched.length +
          '</span></h2><p class="description">' +
          t(
            'Choose which charged item each one is, or mark it as not received.',
            'اختار كل طلب يبقى أنهي سطر، أو علّم إنه ماوصلش.',
          ) +
          '</p>' +
          each(r.unmatched, (o) => {
            const order = [...o.maybe, ...r.items.map((_, i) => i).filter((i) => !o.maybe.includes(i))];
            const free = (i) => r.items[i].shared || c.remaining[i];
            const first = o.maybe.find(free);
            return (
              '<div class="need"><b>' +
              named(byId(o.person).name) +
              '</b><div class="dish">' +
              lineText(o) +
              '</div><div class="actions"><select id="pick-' +
              o.id +
              '" aria-label="' +
              t('Charged item', 'سطر الفاتورة') +
              '"><option value="">' +
              t('Choose an item…', 'اختار صنف…') +
              '</option>' +
              each(
                order,
                (i) =>
                  '<option value="' +
                  i +
                  '" ' +
                  (free(i) ? '' : 'disabled ') +
                  (i === first ? 'selected' : '') +
                  '>' +
                  esc(r.items[i].name) +
                  ' · ' +
                  plain(Math.round(r.items[i].amount / r.items[i].qty)) +
                  '</option>',
              ) +
              '</select>' +
              button(
                'assign',
                t('Match', 'طابق'),
                'check',
                'btn primary compact',
                'data-key="' + o.id + '"',
              ) +
              button(
                'gone',
                t('Not received', 'ماوصلش'),
                '',
                'btn light compact',
                'data-key="' + o.id + '"',
              ) +
              '</div></div>'
            );
          }) +
          '</section>'
        : '') +
      '<section class="box"><div class="section-head"><h2>' +
      t('Charged items', 'سطور الفاتورة') +
      '</h2><span class="count">' +
      (c.left ? c.left + t(' left', ' متبقي') : t('All assigned', 'تم التوزيع')) +
      '</span></div>' +
      each(r.items, (it, i) => matchLine(it, i, c)) +
      '</section></div><div class="stack sticky">' +
      matchPanel(c) +
      '</div></div></div>';
  }
  function matchLine(it, i, c) {
    const r = room,
      typed = r.orders.filter((o) => r.links[o.id] === i && C.nameKey(o.name) !== C.nameKey(it.name)),
      rest = r.people.filter((p) => !p.counts[i]),
      at = (p, d) => 'data-i="' + i + '" data-d="' + d + '" data-p="' + p.id + '" ';
    return (
      '<div class="match-line"><div class="dish"><span><b dir="ltr">' +
      it.qty +
      ' ×</b> ' +
      named(it.name) +
      (c.remaining[i]
        ? '<small class="orange">' +
          (it.shared
            ? t('Choose who shares it', 'اختار مين بيشارك')
            : c.remaining[i] + t(' not assigned', ' من غير صاحب')) +
          '</small>'
        : '') +
      each(
        typed,
        (o) =>
          '<small>' +
          named(byId(o.person)?.name) +
          t(' wrote “', ' كتب «') +
          named(o.name) +
          t('”', '»') +
          '</small>',
      ) +
      '</span><b>' +
      price(it.amount) +
      '</b></div>' +
      each(r.people, (p) =>
        p.counts[i]
          ? '<div class="who">' +
            avatar(p) +
            named(p.name) +
            '<span class="push"></span>' +
            (it.shared
              ? tool('delta', t('Remove ', 'حذف ') + p.name, 'x', at(p, -1))
              : '<div class="stepper on" dir="ltr">' +
                tool('delta', t('One less for ', 'أقل لـ ') + p.name, 'minus', at(p, -1)) +
                '<b>' +
                p.counts[i] +
                '</b>' +
                tool(
                  'delta',
                  t('One more for ', 'أكتر لـ ') + p.name,
                  'plus',
                  at(p, 1) + (c.remaining[i] ? '' : 'disabled'),
                ) +
                '</div>') +
            '</div>'
          : '',
      ) +
      '<div class="actions line-tools">' +
      (rest.length && (it.shared || c.remaining[i])
        ? '<select data-who="' +
          i +
          '" aria-label="' +
          t('Add a person to ', 'أضف شخص لـ ') +
          esc(it.name) +
          '"><option value="">' +
          t('Add person…', 'أضف شخص…') +
          '</option>' +
          each(rest, (p) => '<option value="' + p.id + '">' + esc(p.name) + '</option>') +
          '</select>'
        : '') +
      button(
        'shareLine',
        it.shared ? t('Shared', 'مشترك') : t('Share it', 'خليه مشترك'),
        'users',
        'btn compact ' + (it.shared ? 'outline' : 'simple'),
        'data-i="' + i + '" aria-pressed="' + it.shared + '"',
      ) +
      '</div></div>'
    );
  }
  function matchPanel(c) {
    const ok = !c.left && !room.unmatched.length;
    return (
      '<section class="box host-panel"><h3>' +
      t('Final check', 'المراجعة الأخيرة') +
      '</h3>' +
      row(t('Food', 'الأكل'), price(c.subtotal)) +
      each(C.feeKeys, (k) =>
        room.fees[k] ? row(fees()[k], price(room.fees[k] * (k === 'discount' ? -1 : 1))) : '',
      ) +
      row(t('Total', 'الإجمالي'), amt(c.total), 'grand') +
      button('review', t('Review shares', 'راجع الأنصبة'), 'lock', 'btn primary full', ok ? '' : 'disabled') +
      '<small>' +
      (ok
        ? t('Nobody sees an amount until you approve.', 'محدش هيشوف مبلغ غير لما توافق.')
        : t('Match every order and assign every item first.', 'طابق كل الطلبات ووزّع كل السطور الأول.')) +
      '</small>' +
      button('edit', t('Fix prices', 'صحّح الأسعار'), 'pen-line', 'btn light full') +
      button('collectAsk', t('Back to ordering', 'ارجع لجمع الطلبات'), 'rotate-ccw', 'btn simple full') +
      '</section>'
    );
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
    proofs = previewImage ? [previewImage] : [];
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
    cloudRequest = null,
    photoMode = 'device';
  const promptText =
    'Read the attached Egyptian food order. All images show the same order, so list a row once if two screenshots overlap. Keep Arabic item names and quantities exactly as shown, and include a chosen size or paid extra in the name. Count badges are quantities, not prices. Ignore loyalty points. Return only plain text with one line per item in the format quantity|name|line total in EGP. Then use separate lines for any printed amounts in the format Subtotal|value, Delivery|value, Service|value, Tax|value, Discount|positive value, Total|value. Never calculate a missing printed total. Use only digits and decimal points for numbers. Skip absent charges. No header, bullets or currency labels.';
  function scanMenu() {
    modal(
      t('Add the prices', 'أضف الأسعار'),
      '<div class="ai-choice"><div class="ai-title">' +
        icon('scan-line', 24) +
        '<h3>' +
        t('App screenshots', 'صور من التطبيق') +
        '</h3></div><p>' +
        (cloudEnabled
          ? t(
              'Choose up to 4 screenshots of the checkout. They’re sent to Claude to be read. Hide your address first.',
              'اختار لحد ٤ صور من صفحة الدفع. هتتبعت لـ Claude للقراءة. اخفي عنوانك الأول.',
            )
          : t(
              'Send the screenshots to Claude with our request, then paste the reply here.',
              'ابعت الصور لـ Claude مع الطلب الجاهز، والصق الرد هنا.',
            )) +
        '</p>' +
        (cloudEnabled
          ? button('pickCloud', t('Choose screenshots', 'اختار الصور'), 'camera', 'btn primary full')
          : '') +
        button(
          'chatImport',
          t('Paste from Claude', 'الصق من Claude'),
          'clipboard-paste',
          'btn full ' + (cloudEnabled ? 'light' : 'primary'),
        ) +
        '</div><div class="ai-choice device-choice"><h3>' +
        t('Printed receipt', 'فاتورة ورقية') +
        '</h3><p>' +
        t(
          'Your phone reads it and the photo stays with you. Not for app screenshots.',
          'موبايلك بيقراها والصورة بتفضل عندك. مش لصور التطبيقات.',
        ) +
        '</p>' +
        button('pickDevice', t('Choose photo', 'اختار صورة'), 'camera', 'btn light full') +
        '</div>' +
        button('close', t('Type them myself', 'هكتبها بنفسي'), 'pen-line', 'btn simple full'),
    );
  }
  function chatImport() {
    modal(
      t('Paste from Claude', 'الصق من Claude'),
      '<p>' +
        t(
          'Copy the request, send it to Claude with your screenshots, then paste the reply here.',
          'انسخ الطلب وابعته لـ Claude مع الصور، والصق الرد هنا.',
        ) +
        '</p>' +
        button('copyPrompt', t('Copy request', 'انسخ الطلب'), 'copy', 'btn light full') +
        '<label class="field"><span>' +
        t('Reply', 'الرد') +
        '</span><textarea dir="auto" rows="8" maxlength="16000" id="chatText" placeholder="2|Tea|30&#10;1|Foul|25&#10;Subtotal|55&#10;Delivery|10&#10;Total|65"></textarea></label>' +
        button('useChat', t('Review prices', 'راجع الأسعار'), 'receipt-text', 'btn primary full'),
    );
  }
  function adoptReceipt(d, source, photos = []) {
    close();
    if (current !== 'create') startEditor();
    clearReceipt();
    proofs = photos;
    draft.items = d.items.map((it) => ({
      ...itemOf({ name: it.name, qty: it.qty || '', amount: it.amount, shared: false }, null),
      review: it.review,
      unitCheck: it.unit ?? null,
    }));
    for (const k of C.feeKeys) draft.fees[k] = nstr(d.fees[k]) || '';
    draft.scanned = true;
    draft.source = source;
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
  async function scanOnline(files) {
    const token = ++scanJob;
    cloudRequest = new AbortController();
    const controller = cloudRequest;
    const timeout = setTimeout(() => controller.abort(), 65000);
    modal(
      t('Reading the order', 'جاري قراءة الطلب'),
      '<progress></progress><p>' +
        t('Reading items, quantities and prices.', 'بنقرأ الأصناف والكميات والأسعار.') +
        '</p>' +
        button('close', t('Cancel', 'إلغاء'), 'x', 'btn light full'),
    );
    const urls = files.map((f) => URL.createObjectURL(f));
    try {
      const images = [];
      for (const url of urls) {
        const image = new Image();
        image.src = url;
        await image.decode();
        const scale = Math.min(1, 2576 / Math.max(image.width, image.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
        images.push(canvas.toDataURL('image/jpeg', 0.85).split(',')[1]);
      }
      const r = await fetch('/api/scan', {
        method: 'POST',
        headers: { 'X-Sofra': '1', 'Content-Type': 'application/json' },
        body: JSON.stringify({ images }),
        cache: 'no-store',
        signal: controller.signal,
      });
      const d = await r.json();
      if (!r.ok) throw Error(d.error);
      if (token !== scanJob) throw Error('cancelled');
      adoptReceipt(d, 'cloud', urls);
    } catch (e) {
      urls.forEach((u) => URL.revokeObjectURL(u));
      if (token !== scanJob) return;
      modal(
        t('Could not read it', 'تعذرت القراءة'),
        '<p>' +
          (e.message === 'scanLimit'
            ? t(
                'Wait a few seconds. The limit is 20 readings a day.',
                'استنى كام ثانية. الحد ٢٠ قراءة في اليوم.',
              )
            : e.message === 'scanLarge'
              ? t('Crop the screenshots and try again.', 'قص الصور وجرب تاني.')
              : t(
                  'Try clearer screenshots, paste from Claude or type the prices.',
                  'جرب صور أوضح أو الصق من Claude أو اكتب الأسعار.',
                )) +
          '</p>' +
          button('scan', t('Other ways', 'طرق تانية'), 'scan-line', 'btn primary full'),
      );
    } finally {
      clearTimeout(timeout);
      if (cloudRequest === controller) cloudRequest = null;
    }
  }
  function choosePhoto() {
    $('#upload').value = '';
    $('#upload').multiple = photoMode === 'cloud';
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
    const files = [...e.target.files].slice(0, 4);
    if (!files.length) return;
    if (files.some((f) => !/^image\//.test(f.type) || f.size > 25 * 1024 * 1024))
      return notify(t('Choose images under 25 MB.', 'اختر صور أقل من ٢٥ ميجا.'), true);
    if (current !== 'create') startEditor();
    close();
    if (photoMode === 'cloud') return scanOnline(files);
    previewImage = URL.createObjectURL(files[0]);
    turns = 0;
    scanReport = null;
    scanType = ar ? 'ara+eng' : 'eng+ara';
    readPhoto();
  };
  // Bill invitation, live selection and settlement.
  function personForm(join) {
    return (
      field(
        join ? t('Your name', 'اسمك') : t('Name', 'الاسم'),
        '<input id="newName" dir="auto" maxlength="36" autocomplete="off" placeholder="' +
          t('e.g. Mariam', 'مثلاً مريم') +
          '" ' +
          (join ? '' : 'autofocus list="contacts"') +
          '>' +
          (join
            ? ''
            : '<datalist id="contacts">' +
              each(people, (p) => '<option value="' + esc(p.name) + '">') +
              '</datalist>'),
      ) +
      button(
        join ? 'join' : 'addPerson',
        join ? t('Join', 'انضم') : t('Add person', 'أضف شخص'),
        'user-round-plus',
        'btn primary full',
      ) +
      (join ? '<div class="error" role="alert"></div>' : '')
    );
  }
  function invitation() {
    document.title = room.title + ' · Sofra';
    const shut = room.locked || room.stage === 'match' || (room.stage === 'order' && C.closed(room));
    main.innerHTML =
      '<section class="box narrow"><div class="well yellow">' +
      icon('utensils', 27) +
      '</div><h1>' +
      named(room.title) +
      '</h1><p>' +
      named(room.host) +
      (room.stage === 'order'
        ? t(' is collecting an order. Add what you want.', ' بيجمع طلب. اكتب عايز إيه.')
        : t(' invited you to split this bill.', ' دعاك لمشاركة الفاتورة.')) +
      '</p>' +
      (shut
        ? '<div class="note">' +
          icon('lock') +
          '<span>' +
          t(
            'This is closed to new people. Already joined on another phone? Ask the host for your personal link.',
            'مقفول لأي حد جديد. لو انضميت من موبايل تاني، اطلب رابطك الشخصي من المنظم.',
          ) +
          '</span></div>'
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
            'In this sample, use “View as” to switch between the host and guests.',
            'في المثال ده، بدّل بين المنظم والضيوف من قائمة العرض.',
          ) +
          '</p>' +
          button('close', t('Got it', 'تمام'), 'check', 'btn primary full'),
      );
    if (!isHost()) return;
    const expired = Date.now() >= room.expires;
    const qr = qrcode(0, 'M');
    qr.addData(fullLink());
    qr.make();
    modalRev = room.rev;
    const shut = room.locked || room.stage === 'match';
    modal(
      t('Invite', 'الدعوة'),
      '<div class="invite">' +
        (expired
          ? '<div class="note warning">' + t('These links have expired.', 'الروابط انتهت.') + '</div>'
          : shut
            ? '<p>' +
              t(
                'This is closed to new people. Send a personal link to anyone who needs to get back in.',
                'مقفول لأي حد جديد. ابعت رابط شخصي لأي حد محتاج يدخل تاني.',
              ) +
              '</p>'
            : '<div class="group-invite"><h3>' +
              t('Group link', 'رابط المجموعة') +
              '</h3><div class="qr">' +
              qr.createSvgTag({ cellSize: 5, margin: 20, scalable: true }) +
              '</div><div class="actions">' +
              button('copy', t('Copy link', 'انسخ الرابط'), 'copy', 'btn primary grow') +
              (navigator.share ? button('native', t('Share', 'مشاركة'), 'share-2', 'btn light') : '') +
              '</div></div>') +
        (room.people.length > 1
          ? '<div class="seats"><h3>' +
            t('Personal links', 'الروابط الشخصية') +
            '</h3><small>' +
            t(
              'Opens as that person on any phone. Send it only to them.',
              'بيفتح باسم الشخص على أي موبايل. ابعته لصاحبه بس.',
            ) +
            '</small>' +
            each(
              room.people.slice(1),
              (p) =>
                '<div class="seat">' +
                avatar(p) +
                '<b>' +
                named(p.name) +
                '</b>' +
                (p.seat
                  ? button(
                      'seatCopy',
                      t('Copy', 'انسخ'),
                      'copy',
                      'btn compact outline',
                      'data-i="' + p.id + '"',
                    ) +
                    (navigator.share
                      ? tool('seatSend', t('Share', 'مشاركة'), 'share-2', 'data-i="' + p.id + '"')
                      : '')
                  : button(
                      'seat',
                      t('Create link', 'اعمل رابط'),
                      'link',
                      'btn compact light',
                      'data-i="' + p.id + '"',
                    )) +
                '</div>',
            ) +
            '</div>'
          : '') +
        (room.locked
          ? ''
          : button('add', t('Add a person', 'أضف شخص'), 'user-round-plus', 'btn light full')) +
        (expired
          ? ''
          : '<small>' + t('Links work until ', 'الروابط شغالة لحد ') + timeLabel(room.expires) + '</small>') +
        button(
          'extend',
          t('Extend for 30 days', 'مدّ ٣٠ يوم'),
          'clock-3',
          expired ? 'btn primary full' : 'btn simple full',
        ) +
        button(
          'renewPrompt',
          t('Replace the group link', 'غيّر رابط المجموعة'),
          'refresh-cw',
          'btn simple full',
        ) +
        '</div>',
    );
  }
  function demoBanner() {
    return (
      '<div class="demo-bar"><div class="with-icon">' +
      icon('mouse-pointer-click') +
      '<b>' +
      t('Sample', 'مثال') +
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
      host = isHost();
    if (!byId(activeId) || !host || locked) activeId = myId();
    const person = byId(activeId),
      individual = c.people.find((p) => p.id === activeId);
    main.innerHTML =
      '<div class="wrap subpage live">' +
      roomHead(c) +
      '<div class="layout"><div class="stack">' +
      (!locked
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
          '</span></div><div class="meter"><div style="width:' +
          100 * (1 - c.left / r.items.reduce((n, it) => n + (it.shared ? 1 : it.qty), 0)) +
          '%"></div></div><div class="pick-list">' +
          each(r.items, (it, i) => pickRow(it, i, person, c)) +
          '</div><div class="picks-footer">' +
          icon('users', 17) +
          t(
            'Shared dishes are split equally between those who pick them.',
            'الأطباق المشتركة بتتقسم بالتساوي بين اللي اختاروها.',
          ) +
          '</div></section>'
        : '') +
      '<div class="mobile-amount">' +
      personal(c, person, individual) +
      '</div>' +
      (host ? team(c) : '') +
      '<section class="box order"><div class="section-head"><h2>' +
      t('Full bill', 'الفاتورة كاملة') +
      '</h2>' +
      (host && !locked ? button('edit', t('Edit', 'تعديل'), 'pen-line', 'btn simple') : '') +
      '</div>' +
      each(
        r.items,
        (it, i) =>
          row(
            '<bdi>' + it.qty + ' × ' + esc(it.name) + '</bdi>' + (it.shared ? ' ' + icon('users', 15) : ''),
            price(it.amount),
          ) + (locked ? '<div class="picked-names">' + pickedNames(i) + '</div>' : ''),
      ) +
      row(t('Subtotal', 'قبل المصاريف'), price(c.subtotal), 'subtotal') +
      each(C.feeKeys, (k) =>
        r.fees[k] ? row(fees()[k], price(r.fees[k] * (k === 'discount' ? -1 : 1))) : '',
      ) +
      row(t('Total', 'الإجمالي'), amt(c.total), 'grand') +
      '</section></div><div class="stack sticky side"><div class="desktop-amount">' +
      personal(c, person, individual) +
      '</div>' +
      (host ? hostPanel(c) : '') +
      '</div></div>' +
      (host ? '<div class="mobile-summary">' + hostPanel(c) + '</div>' : '') +
      (!locked
        ? '<div class="mobile-bottom"><div><small>' +
          t('Est. share', 'نصيبك المبدئي') +
          '</small>' +
          amt(individual.total) +
          '</div>' +
          button('scrollSummary', t('Review', 'راجع الحساب'), 'receipt-text', 'btn primary') +
          '</div>'
        : '') +
      '</div>';
  }
  const pickedNames = (i) =>
    each(room.people, (u) =>
      u.counts[i]
        ? '<span class="mini-name color' +
          u.color +
          '">' +
          named(u.name) +
          (u.counts[i] > 1 ? ' ×' + u.counts[i] : '') +
          '</span>'
        : '',
    );
  function pickRow(it, i, p, c) {
    const mine = p.counts[i],
      rem = c.remaining[i],
      who = room.people.filter((u) => u.counts[i]);
    const meta = it.shared
      ? t('Shared · ', 'مشترك · ') + who.length + t(' joined', ' مشارك')
      : it.qty + t(' ordered · ', ' وحدات · ') + rem + t(' left', ' متبقي');
    return (
      '<div class="pick-row"><div class="pick-text"><b>' +
      named(it.name) +
      '</b><div class="subtle">' +
      (it.shared ? icon('users', 15) : '') +
      meta +
      '</div>' +
      (who.length ? '<div class="picked-names">' + pickedNames(i) + '</div>' : '') +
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
    return (
      '<section class="box personal"><div class="eyebrow">' +
      (self ? t('Your share', 'نصيبك') : t('Share for ', 'حساب ') + named(p.name)) +
      (r.locked ? '' : ' · ' + t('Estimate', 'مبدئي')) +
      '</div><div class="big-amt">' +
      amt(m.total) +
      '</div>' +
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
          each(C.feeKeys, (k) => (m[k] ? row(fees()[k], price(m[k])) : '')) +
          '</div>'
        : '<p>' +
          (r.locked
            ? t('No items for you.', 'مفيش أصناف ليك.')
            : t('Pick an item to see your share here.', 'اختار صنف عشان يظهر حسابك هنا.')) +
          '</p>') +
      (!r.locked
        ? '<small>' +
          t('Totals may change before the host finalizes.', 'الإجمالي ممكن يتغير لحد تثبيت الحساب.') +
          '</small>'
        : '') +
      (!host
        ? guestMoney(true)
        : r.locked
          ? '<div class="note">' +
            icon('check') +
            t(
              'You paid the restaurant, so this share stays with you.',
              'أنت دفعت للمطعم، فنصيبك محسوب عليك.',
            ) +
            '</div>'
          : '') +
      '</section>'
    );
  }
  const KIND = () => ({
    cash: t('Cash', 'كاش'),
    instapay: 'InstaPay',
    other: t('Other', 'طريقة تانية'),
    credit: t('Credit', 'رصيد'),
    return: t('Returned', 'مرتجع'),
  });
  // Cancelled entries stay visible so the record can be trusted.
  function ledger(id) {
    const list = room.payments.filter((e) => e.person === id);
    const label = (e) =>
      e.kind !== 'credit'
        ? KIND()[e.kind]
        : e.amount < 0
          ? t('Kept as credit', 'اتحفظ كرصيد')
          : t('Paid from credit', 'اتدفع من الرصيد');
    return list.length
      ? '<div class="ledger">' +
          each(
            list,
            (e) =>
              '<div class="entry ' +
              (e.voided ? 'voided' : '') +
              '"><span>' +
              label(e) +
              '<small>' +
              timeLabel(e.at) +
              ' · ' +
              (e.by === myId()
                ? t('by you', 'سجلته أنت')
                : t('by ', 'سجله ') + named(byId(e.by)?.name || '')) +
              (e.voided ? ' · ' + t('cancelled', 'ملغي') : '') +
              '</small></span><b>' +
              amt(e.amount) +
              '</b>' +
              (!e.voided && (isHost() || e.by === myId())
                ? tool('voidAsk', t('Cancel this entry', 'إلغاء التسجيل'), 'x', 'data-key="' + e.id + '"')
                : '') +
              '</div>',
          ) +
          '</div>'
      : '';
  }
  function guestMoney(inside = false) {
    const r = room,
      m = C.calc(r).people.find((p) => p.id === myId()),
      link = /^https:/i.test(r.pay);
    const html =
      (!r.locked || (!m.total && !m.paid)
        ? ''
        : m.balance > 0
          ? (m.paid ? row(t('Paid', 'دفعت'), amt(m.paid)) : '') +
            row(t('Left to pay', 'باقي عليك'), amt(m.balance), 'grand') +
            (r.pay && !link
              ? '<div class="pay-address"><bdi>' +
                esc(r.pay) +
                '</bdi>' +
                tool('copyAddress', t('Copy address', 'نسخ العنوان'), 'copy') +
                '</div>'
              : '') +
            '<div class="actions pay-row">' +
            button('copyAmount', t('Copy amount', 'انسخ المبلغ'), 'copy', 'btn light grow') +
            (link
              ? '<a class="btn instapay grow" href="' +
                esc(r.pay) +
                '" target="_blank" rel="noopener noreferrer">' +
                icon('smartphone') +
                '<span>' +
                t('Open InstaPay', 'افتح إنستاباي') +
                '</span></a>'
              : '') +
            '</div>'
          : '<div class="note">' +
            icon('circle-check') +
            '<span>' +
            (m.balance < 0
              ? named(r.people[0].name) + t(' owes you ', ' عليه ليك ') + amt(-m.balance)
              : t('All paid', 'تم الدفع')) +
            '</span></div>') +
      ledger(myId()) +
      button(
        'payForm',
        t('I paid…', 'أنا دفعت…'),
        'hand-coins',
        r.locked && m.balance > 0 ? 'btn primary full' : 'btn light full',
        'data-i="' + myId() + '"',
      ) +
      '<small>' +
      t('This records a payment. It doesn’t send money.', 'ده بيسجل الدفع بس، مش بيحوّل فلوس.') +
      '</small>';
    return inside
      ? '<div class="guest-money">' + html + '</div>'
      : '<section class="box guest-money">' + html + '</section>';
  }
  function payForm(id) {
    const m = C.calc(room).people.find((p) => p.id === id),
      host = isHost(),
      due = room.locked && m.balance > 0;
    payKey = C.freshId();
    payKind = host || !room.pay ? 'cash' : 'instapay';
    modal(
      host ? t('Payment from ', 'دفعة من ') + named(byId(id).name) : t('How much did you pay?', 'دفعت كام؟'),
      (due ? row(t('Left to pay', 'المتبقي'), amt(m.balance)) : '') +
        field(
          t('Amount in EGP', 'المبلغ بالجنيه'),
          '<div class="amount-input"><input id="payAmount" inputmode="decimal" maxlength="12" value="' +
            (due ? nstr(m.balance) : '') +
            '" placeholder="0.00"></div>',
        ) +
        '<div class="switch" role="group">' +
        each(['cash', 'instapay', 'other'], (k) =>
          button(
            'payKind',
            KIND()[k],
            '',
            'btn grow ' + (payKind === k ? 'active' : ''),
            'data-key="' + k + '" aria-pressed="' + (payKind === k) + '"',
          ),
        ) +
        '</div>' +
        button(
          'savePayment',
          t('Save payment', 'سجّل الدفع'),
          'check',
          'btn primary full',
          'data-i="' + id + '"',
        ),
    );
    $('#payAmount').select();
  }
  function team(c) {
    const r = room;
    const entries = r.people.map((p, i) => ({ p, q: c.people[i] }));
    const visible = entries.filter(
      ({ p, q }) =>
        !r.locked ||
        payFilter === 'all' ||
        (p.id && (payFilter === 'paid' ? q.total && q.balance <= 0 : q.balance > 0)),
    );
    const stateOf = (p, q) => {
      if (!p.id) return r.locked ? t('Paid the restaurant', 'دفع للمطعم') : t('Host', 'المنظم');
      if (!r.locked)
        return (
          (q.active ? t('Items picked', 'اختار') : t('No items yet', 'لسه مختارش')) +
          (q.paid ? ' · ' + t('paid ', 'دفع ') + plain(q.paid) : '')
        );
      if (!q.total && !q.paid) return t('Nothing due', 'مفيش مستحق');
      if (q.balance < 0) return t('Paid extra', 'دفع زيادة');
      if (!q.balance) return t('Paid', 'دفع');
      return q.paid
        ? t('Paid ', 'دفع ') + plain(q.paid) + t(' of ', ' من ') + plain(q.total)
        : t('Not paid', 'لسه مدفعش');
    };
    return (
      '<section class="box team"><div class="section-head"><h2>' +
      (r.locked ? t('Payments', 'المدفوعات') : t('Everyone', 'المشاركين')) +
      ' <span class="light-num">' +
      r.people.length +
      '</span></h2>' +
      (r.locked ? '' : button('add', t('Add person', 'أضف شخص'), 'user-round-plus', 'btn simple')) +
      '</div>' +
      (r.locked
        ? '<div class="tracker">' +
          each(['all', 'owes', 'paid'], (key) =>
            button(
              'paymentFilter',
              { all: t('All', 'الكل'), owes: t('Still owes', 'لسه عليه'), paid: t('Paid', 'دفع') }[key],
              '',
              'btn compact ' + (payFilter === key ? 'primary' : 'light'),
              'data-key="' + key + '"',
            ),
          ) +
          '</div>'
        : '') +
      (each(visible, ({ p, q }) => {
        const late = r.locked && q.balance > 0,
          extra = r.locked && q.balance < 0,
          at = 'data-i="' + p.id + '"';
        return (
          '<div class="diner"><div class="person">' +
          avatar(p) +
          '<div class="list-copy"><b>' +
          named(p.name) +
          '</b><small class="' +
          (late || extra ? 'orange' : r.locked && p.id && q.total ? 'green' : '') +
          '">' +
          stateOf(p, q) +
          '</small></div><b class="push">' +
          amt(late || extra ? Math.abs(q.balance) : q.total) +
          '</b>' +
          (!p.id && r.locked ? '' : tool('person', t('Manage ', 'إدارة ') + p.name, 'ellipsis', at)) +
          '</div>' +
          (late
            ? '<div class="actions quick">' +
              button(
                'cashNow',
                t('Paid in cash', 'دفع كاش') + ' · ' + plain(q.balance),
                'banknote',
                'btn compact outline',
                at,
              ) +
              button('payForm', t('Other amount', 'مبلغ تاني'), '', 'btn compact light', at) +
              button('remind', t('Remind', 'ذكّره'), 'copy', 'btn compact simple', at) +
              '</div>'
            : extra
              ? extraButtons(p)
              : '') +
          '</div>'
        );
      }) || '<p class="empty">' + t('Nobody here.', 'مفيش حد هنا.') + '</p>') +
      '</section>'
    );
  }
  const extraButtons = (p) =>
    '<div class="actions quick">' +
    button(
      'giveBack',
      t('I returned it', 'رجّعتها'),
      'rotate-ccw',
      'btn compact outline',
      'data-i="' + p.id + '"',
    ) +
    (demo
      ? ''
      : button(
          'keepCredit',
          t('Keep as credit', 'خليها رصيد'),
          'wallet',
          'btn compact light',
          'data-i="' + p.id + '"',
        )) +
    '</div>';
  function hostPanel(c) {
    if (!room.locked)
      return (
        '<section class="box host-panel"><h3>' +
        t('Host controls', 'إدارة الفاتورة') +
        '</h3>' +
        row(t('Items left', 'الوحدات المتبقية'), c.left) +
        row(
          t('Picked items', 'اختاروا أصناف'),
          c.people.filter((p) => p.active).length + ' / ' + room.people.length,
        ) +
        (c.received ? row(t('Already paid', 'اتدفع'), amt(c.received)) : '') +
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
    return (
      '<section class="box host-panel"><div class="line"><h3>' +
      t('Money', 'الفلوس') +
      '</h3>' +
      icon(c.settled ? 'circle-check' : 'wallet', 22) +
      '</div>' +
      row(t('To collect', 'المطلوب تحصيله'), amt(c.due)) +
      row(t('Received', 'تم الاستلام'), amt(c.received)) +
      '<div class="meter"><div style="width:' +
      (c.due ? (100 * (c.due - c.outstanding)) / c.due : 100) +
      '%"></div></div>' +
      row(t('Still owed', 'المتبقي'), amt(c.outstanding), 'grand') +
      (c.extra ? row(t('Extra you’re holding', 'زيادة عندك'), amt(c.extra)) : '') +
      '<small>' +
      (c.settled
        ? t('Everyone is settled.', 'كل الحسابات اتسددت.')
        : t(
            'Guest entries count right away. Check them against InstaPay and cancel any that never arrived.',
            'اللي بيسجله الضيوف بيتحسب على طول. راجعه مع إنستاباي وألغِ أي حاجة ماوصلتش.',
          )) +
      '</small></section>'
    );
  }
  function manage() {
    modalRev = room.rev;
    modal(
      t('Manage', 'إدارة'),
      button(
        'info',
        t('Restaurant, app and InstaPay', 'المطعم والتطبيق وإنستاباي'),
        'pen-line',
        'btn light full',
      ) +
        (room.locked
          ? button('unlockPrompt', t('Correct the bill', 'صحّح الفاتورة'), 'lock-open', 'btn light full')
          : '') +
        (room.stage !== 'order'
          ? button('summary', t('Copy a summary', 'انسخ ملخص'), 'clipboard-list', 'btn light full')
          : '') +
        (demo
          ? ''
          : button(
              'archive',
              room.archived ? t('Take out of archive', 'رجّع من الأرشيف') : t('Archive', 'انقل للأرشيف'),
              'files',
              'btn light full',
            ) +
            (room.payments.length
              ? '<small>' + translated('keepRecord') + '</small>'
              : button('deletePrompt', t('Delete', 'حذف'), 'trash-2', 'btn simple danger full'))),
    );
  }
  function personMenu(id) {
    const p = byId(id),
      m = C.calc(room).people.find((x) => x.id === id),
      at = 'data-i="' + id + '"';
    const contact = people.find((x) => x.id === p.contact),
      credit = (p.contact && room.credit?.[p.contact]) || 0;
    modalRev = room.rev;
    modal(
      named(p.name),
      (id && room.locked
        ? row(t('Share', 'نصيبه'), amt(m.total)) +
          row(t('Paid', 'دفع'), amt(m.paid)) +
          row(
            m.balance < 0 ? t('Extra', 'زيادة') : t('Still owes', 'باقي عليه'),
            amt(Math.abs(m.balance)),
            'grand',
          )
        : '') +
        (id ? ledger(id) : '') +
        (id && room.locked && m.balance < 0 ? extraButtons(p) : '') +
        (id && room.locked && m.balance > 0 && credit > 0
          ? button(
              'useCredit',
              t('Use their credit', 'استخدم رصيده') + ' · ' + plain(Math.min(credit, m.balance)),
              'wallet',
              'btn primary full',
              at,
            )
          : '') +
        (id ? button('payForm', t('Record a payment', 'سجّل دفعة'), 'hand-coins', 'btn light full', at) : '') +
        (room.stage === 'open' && !room.locked
          ? button(
              'selectPerson',
              t('Pick items for them', 'اختار له الأصناف'),
              'utensils',
              'btn light full',
              at,
            )
          : '') +
        (room.stage === 'order'
          ? button('orderFor', t('Add a dish for them', 'أضف له صنف'), 'utensils', 'btn light full', at)
          : '') +
        (id && !demo
          ? button(
              'contactAsk',
              contact
                ? t('Contact: ', 'جهة الاتصال: ') + named(contact.name)
                : t('Link to a contact', 'اربطه بجهة اتصال'),
              'circle-user-round',
              'btn light full',
              at,
            ) +
            (p.seat
              ? button(
                  'seatCopy',
                  t('Copy personal link', 'انسخ الرابط الشخصي'),
                  'copy',
                  'btn light full',
                  at,
                )
              : '') +
            button(
              'seat',
              p.seat ? t('Replace their link', 'غيّر رابطه') : t('Create a personal link', 'اعمل رابط شخصي'),
              'link',
              'btn simple full',
              at,
            )
          : '') +
        (id && !room.locked && !room.payments.some((e) => e.person === id)
          ? button('removePerson', t('Remove', 'حذف'), 'user-round-minus', 'btn simple danger full', at)
          : ''),
    );
  }
  function contactForm(id, next = '') {
    const p = byId(id),
      same = (x) => C.nameKey(x.name) === C.nameKey(p.name),
      at = 'data-i="' + id + '" data-next="' + next + '" ';
    const list = [...people].sort((a, b) => same(b) - same(a));
    modal(
      t('Who is ', 'مين ') + named(p.name) + t('?', '؟'),
      '<p>' +
        t(
          'Linking keeps one balance for this person across all your orders.',
          'الربط بيخلي للشخص رصيد واحد في كل طلباتك.',
        ) +
        '</p><div class="contact-list">' +
        each(list, (x) =>
          button(
            'linkContact',
            named(x.name) + (same(x) ? ' <span class="tiny">' + t('Same name', 'نفس الاسم') + '</span>' : ''),
            p.contact === x.id ? 'check' : '',
            'btn full ' + (same(x) || p.contact === x.id ? 'outline' : 'light'),
            at + 'data-key="' + x.id + '"',
          ),
        ) +
        '</div>' +
        button(
          'newContact',
          t('Save as a new contact', 'احفظ كجهة اتصال جديدة'),
          'user-round-plus',
          'btn ' + (list.some(same) ? 'light' : 'primary') + ' full',
          at,
        ) +
        (p.contact
          ? button(
              'linkContact',
              t('Unlink', 'فك الربط'),
              '',
              'btn simple full',
              'data-i="' + id + '" data-key="" data-next=""',
            )
          : ''),
    );
  }
  function review() {
    const c = C.calc(room);
    modalRev = room.rev;
    const none = room.people.filter((p) => p.id !== 0 && !p.counts.some(Boolean));
    modal(
      t('Approve these shares?', 'توافق على الأنصبة؟'),
      '<p>' +
        t(
          'Everyone will see their final amount and how to pay you.',
          'كل واحد هيشوف المبلغ النهائي وطريقة الدفع ليك.',
        ) +
        '</p>' +
        each(room.people, (p, i) =>
          row(named(p.name) + (i === 0 ? ' ' + hostTag() : ''), amt(c.people[i].total)),
        ) +
        row(t('Bill total', 'الإجمالي'), amt(c.total), 'grand') +
        (none.length
          ? '<div class="note warning">' +
            icon('circle-alert') +
            '<div>' +
            t('No items · ', 'من غير أصناف · ') +
            none.map((p) => named(p.name)).join(t(', ', '، ')) +
            '</div></div>'
          : '') +
        button('lock', t('Approve and collect', 'وافق وابدأ التحصيل'), 'lock', 'btn primary full') +
        button('close', t('Not yet', 'لسه'), '', 'btn simple full'),
    );
  }
  function summary() {
    const c = C.calc(room);
    const text =
      room.title +
      (room.app ? ' · ' + room.app : '') +
      (room.locked ? '' : ' · ' + t('Estimate', 'مبدئي')) +
      '\n' +
      each(room.people, (p, i) => {
        const m = c.people[i];
        const state = !i
          ? t(' (Host)', ' (المنظم)')
          : !room.locked || !m.total
            ? ''
            : m.balance > 0
              ? t(' · Left ', ' · متبقي ') + plain(m.balance)
              : ' ✓';
        return (
          '\n' +
          p.name +
          ' — EGP ' +
          plain(m.total) +
          state +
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
      (room.locked && room.pay && !demo ? '\nInstaPay · ' + room.pay : '');
    modal(
      t('Summary', 'الملخص'),
      '<textarea readonly rows="12" id="summaryText" aria-label="Summary" dir="auto">' +
        esc(text) +
        '</textarea>' +
        button('copySummary', t('Copy', 'نسخ'), 'copy', 'btn primary full'),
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
    d.edition ??= room.edition;
    if (demo) {
      C.act(demo, myId(), d, 'sample');
      return C.project(demo, myId());
    }
    return request('/api/bills/' + room.code, d);
  }
  async function update(d) {
    const id = ++epoch;
    const r = await post(d);
    if (id !== epoch) return null;
    close();
    offline = false;
    if (r.deleted) {
      gotoPath('/');
      await route();
      return null;
    }
    if (['join', 'lock', 'unlock', 'collect'].includes(d.action)) {
      payFilter = 'all';
      window.scrollTo(0, 0);
    }
    openRoom(r);
    return r;
  }
  async function refresh(force = false) {
    if (demo || current !== 'room' || (!force && (dialog.open || busy || document.hidden))) return;
    const token = epoch,
      r = room;
    try {
      const fresh = await request(
        '/api/bills/' + r.code + (force || r.invite || !r.tick ? '' : '?tick=' + r.tick),
      );
      if (token !== epoch || r !== room || current !== 'room' || (!force && (dialog.open || busy))) return;
      if (offline) {
        offline = false;
        if ($('#conn')) $('#conn').hidden = true;
      }
      if (fresh.same || (r.invite && fresh.invite && fresh.locked === r.locked && fresh.stage === r.stage))
        return;
      if (!force && fresh.stage === 'order' && r.stage === 'order' && !r.invite) {
        room = fresh;
        orderPage(true);
        return;
      }
      if (room.locked !== fresh.locked) window.scrollTo(0, 0);
      openRoom(fresh);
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
  // Ask often while people are choosing, less while collecting or idle.
  let lastTouch = Date.now(),
    wasClosed = false;
  for (const name of ['pointerdown', 'keydown'])
    document.addEventListener(name, () => (lastTouch = Date.now()), { passive: true });
  (function poll() {
    const idle = Date.now() - lastTouch > 120000;
    setTimeout(
      async () => {
        if (current === 'room' && room?.stage === 'order' && !room.invite && C.closed(room) !== wasClosed) {
          wasClosed = !wasClosed;
          orderPage(true);
        }
        await refresh();
        poll();
      },
      idle ? 15000 : room?.locked ? 10000 : 4000,
    );
  })();
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) refresh(true);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    if (current === 'home' && signed && !dialog.open && !busy) {
      const id = epoch;
      loadHome()
        .then(() => {
          if (id === epoch && current === 'home' && !dialog.open && !busy) render();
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
    if (e.target.dataset.dish) {
      dish[e.target.dataset.dish] = e.target.value;
      if (e.target.dataset.dish === 'name') $('#estimate').innerHTML = estimates();
    }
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
    if (e.target.id === 'dishFor') dish.person = Number(e.target.value);
    if (e.target.dataset.who && e.target.value) {
      const b = document.createElement('button');
      Object.assign(b.dataset, { do: 'delta', i: e.target.dataset.who, d: '1', p: e.target.value });
      tap(b);
    }
    if (e.target.id === 'viewAs' && demo) {
      activeId = Number(e.target.value);
      openRoom(C.project(demo, activeId));
      window.scrollTo(0, 0);
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing) return;
    if (e.target.dataset.dish) {
      e.preventDefault();
      $('[data-do=saveDish]').click();
      return;
    }
    const actions = { newName: dialog.open ? 'addPerson' : 'join', payAmount: 'savePayment' };
    if (actions[e.target.id]) {
      e.preventDefault();
      document.querySelector('[data-do="' + actions[e.target.id] + '"]')?.click();
    } else if (e.target.dataset.field?.endsWith('.amount') && current === 'create') {
      e.preventDefault();
      $('[data-do=addItem]').click();
    }
  });
  const moneyOf = (id) => C.calc(room).people.find((p) => p.id === id);
  async function savePayment(id, amount, kind, key) {
    await update({ action: 'pay', id, amount, kind, key });
    notify(t('Payment recorded', 'تم تسجيل الدفع'));
  }
  async function settleExtra(action, id) {
    if (action === 'keep' && !byId(id).contact) {
      await loadHome();
      return contactForm(id, action);
    }
    await update({ action, id, key: C.freshId(), balance: moneyOf(id).balance });
    notify(
      {
        use: t('Credit used', 'تم استخدام الرصيد'),
        keep: t('Saved as credit', 'اتحفظ كرصيد'),
        return: t('Recorded as returned', 'اتسجل إنه رجع'),
      }[action],
    );
  }
  async function handle(b) {
    const action = b.dataset.do,
      i = Number(b.dataset.i),
      key = b.dataset.key;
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
        filter = key;
        homePage();
        return;
      case 'open':
        gotoPath('/#b=' + key);
        return route();
      case 'demo':
        if (location.hash) gotoPath('/');
        invite = '';
        startDemo();
        return;
      // Contacts
      case 'contactMenu':
        contactMenu(key);
        return;
      case 'renameContact':
        await request('/api/contacts', { id: key, name: $('#contactName').value });
        await loadHome();
        close();
        homePage();
        return;
      case 'remindContact': {
        const p = people.find((x) => x.id === key);
        return copy(
          t('Hi ', 'أهلاً ') +
            p.name +
            t(', here’s what’s left between us:', '، ده المتبقي بينا:') +
            each(p.rounds, (x) => '\n• ' + x.title + ' (' + dateLabel(x.created) + '): ' + plain(x.balance)) +
            '\n' +
            t('Total: EGP ', 'الإجمالي: ') +
            plain(p.owes) +
            t('. Thank you!', ' جنيه. شكراً!'),
        );
      }
      case 'contactAsk':
        await loadHome();
        contactForm(i);
        return;
      case 'newContact':
      case 'linkContact': {
        const next = b.dataset.next;
        let contact = key;
        if (action === 'newContact') {
          const made = await request('/api/contacts', { name: byId(i).name });
          people.push({ ...made, owes: 0, credit: 0, rounds: [] });
          contact = made.id;
        }
        const r = await update({ action: 'contact', id: i, contact });
        if (r && next) return settleExtra(next, i);
        return;
      }
      // Order rounds
      case 'newRound':
        roundForm();
        return;
      case 'createRound':
        return createRound();
      case 'info':
        roundForm(true);
        return;
      case 'saveInfo':
        return update({
          action: 'info',
          rev: modalRev,
          title: $('#rTitle').value,
          app: $('#rApp').value,
          pay: $('#rPay').value,
        });
      case 'saveDish': {
        const person = isHost() ? Number($('#dishFor')?.value ?? myId()) : myId();
        const d = { action: 'order', id: person, key: dish.key, qty: Number(C.digits(dish.qty)) };
        for (const k of ['name', 'note', 'backup']) d[k] = dish[k];
        C.need(C.clean(d.name) && Number.isInteger(d.qty) && d.qty > 0, 'dish');
        const r = await post(d);
        epoch++;
        dish = { ...newDish(), person };
        openRoom(r);
        notify(t('Saved', 'اتحفظ'));
        return;
      }
      case 'newDish':
        dish = newDish();
        orderPage();
        return;
      case 'editDish': {
        const o = room.orders.find((x) => x.id === key);
        if (!o) return;
        dish = { ...o, qty: String(o.qty), key: o.id };
        orderPage();
        $('#dishForm').scrollIntoView({ block: 'start' });
        return;
      }
      case 'sameDish': {
        const o = room.orders.find((x) => x.id === key);
        if (!o) return;
        await update({
          action: 'order',
          key: C.freshId(),
          name: o.name,
          qty: 1,
          note: o.note,
          backup: o.backup,
        });
        notify(t('Added to your order', 'اتضاف لطلبك'));
        return;
      }
      case 'dropDish':
        if (dish.key === key) dish = newDish();
        return update({ action: 'unorder', key });
      case 'orderFor':
        close();
        dish = { ...newDish(), person: i };
        orderPage();
        $('#dishForm').scrollIntoView({ block: 'start' });
        return;
      case 'copyList':
        return copy(combinedText());
      case 'closeNow':
        return update({ action: 'closes', now: true });
      case 'reopen':
        modal(
          t('Reopen ordering', 'افتح الطلب تاني'),
          field(t('Close ordering', 'قفل الطلب'), deadlineSelect()) +
            button('reopenNow', t('Reopen', 'افتح'), 'lock-open', 'btn primary full'),
        );
        return;
      case 'reopenNow':
        return update({ action: 'closes', closes: chosenDeadline() });
      case 'checkout':
        if (!C.closed(room)) room = await post({ action: 'closes', now: true });
        startEditor('checkout');
        if (!demo) scanMenu();
        return;
      case 'assign': {
        const item = $('#pick-' + CSS.escape(key)).value;
        C.need(item !== '', 'unmatched');
        return update({ action, rev: room.rev, order: key, item: Number(item) });
      }
      case 'gone':
        return update({ action, rev: room.rev, order: key });
      case 'shareLine':
        return update({ action: 'share', rev: room.rev, item: i });
      case 'collectAsk':
        modalRev = room.rev;
        modal(
          t('Back to ordering?', 'ترجع لجمع الطلبات؟'),
          '<p>' +
            t(
              'The prices and matches you entered are cleared. Orders and payments stay.',
              'الأسعار والمطابقة هتتمسح. الطلبات والمدفوعات هتفضل.',
            ) +
            '</p>' +
            button('collect', t('Back to ordering', 'ارجع لجمع الطلبات'), 'rotate-ccw', 'btn primary full'),
        );
        return;
      case 'collect':
        return update({ action, rev: modalRev });
      // Entering prices
      case 'newBill':
        startEditor();
        scanMenu();
        return;
      case 'back':
        if (draft.edit) {
          openRoom(room);
          window.scrollTo(0, 0);
          return refresh(true);
        }
        gotoPath('/');
        return route();
      case 'edit':
        close();
        startEditor('edit');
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
          rows: alt.d.items.map((_, n) => n),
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
        draft.mode = key;
        editor();
        return;
      case 'save':
      case 'acceptTotal':
        return saveBill(action === 'acceptTotal');
      // Links
      case 'share':
        inviteModal();
        return;
      case 'seat':
        if (await update({ action, id: i })) inviteModal();
        return;
      case 'seatCopy':
        return copy(fullLink(byId(i)));
      case 'seatSend':
      case 'native': {
        const p = action === 'seatSend' ? byId(i) : null;
        try {
          await navigator.share({
            title: room.title,
            text: room.title + (p ? ' · ' + p.name : ''),
            url: fullLink(p),
          });
        } catch (e) {
          if (e.name !== 'AbortError') await copy(fullLink(p));
        }
        return;
      }
      case 'copy':
        return copy(fullLink());
      case 'extend':
      case 'renew':
        if (await update({ action, rev: modalRev })) inviteModal();
        return;
      case 'renewPrompt':
        modalRev = room.rev;
        modal(
          t('Replace the group link?', 'تغيّر رابط المجموعة؟'),
          '<p>' +
            t(
              'The old group link stops working, including for people who joined with it. Personal links keep working.',
              'رابط المجموعة القديم هيقف، حتى للي انضموا بيه. الروابط الشخصية هتفضل شغالة.',
            ) +
            '</p>' +
            button('renew', t('Create a new link', 'اعمل رابط جديد'), 'refresh-cw', 'btn primary full') +
            button('close', t('Cancel', 'إلغاء'), 'x', 'btn light full'),
        );
        return;
      // People and picks
      case 'manage':
        manage();
        return;
      case 'add':
        modal(t('Add a person', 'أضف شخص'), personForm(false));
        return;
      case 'join':
        return update({ action, name: $('#newName').value, color: room.count % 6 });
      case 'addPerson': {
        const name = C.clean($('#newName').value),
          known = people.find((p) => p.name === name);
        const r = await update({ action: 'add', name, color: room.people.length % 6 });
        if (r && known && !demo && !r.people.some((p) => p.contact === known.id))
          await update({ action: 'contact', id: r.people.at(-1).id, contact: known.id });
        return;
      }
      case 'delta': {
        const who = b.dataset.p === undefined ? activeId : Number(b.dataset.p);
        return update({
          action: 'change',
          id: who,
          item: i,
          delta: Number(b.dataset.d),
          previous: byId(who).counts[i],
        });
      }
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
            t(' and their items will be removed.', ' وطلباته هيتحذفوا.') +
            '</p>' +
            button('remove', t('Remove', 'حذف'), 'trash-2', 'btn red full', 'data-i="' + i + '"'),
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
      case 'archive':
        return update({ action, value: !room.archived });
      case 'deletePrompt':
        modalRev = room.rev;
        modal(
          t('Delete this?', 'تحذفه؟'),
          '<p>' +
            t('It’s removed for everyone and can’t be undone.', 'هيتحذف عند الكل ومينفعش يرجع.') +
            '</p>' +
            button('delete', t('Delete permanently', 'حذف نهائي'), 'trash-2', 'btn red full') +
            button('close', t('Cancel', 'إلغاء'), '', 'btn light full'),
        );
        return;
      case 'unlockPrompt':
        modalRev = room.rev;
        modal(
          t('Correct the bill?', 'تصحّح الفاتورة؟'),
          '<p>' +
            t(
              'Recorded payments stay. After you approve again, each balance follows the new prices.',
              'المدفوعات المسجلة هتفضل. بعد ما توافق تاني، المتبقي هيتحسب بالأسعار الجديدة.',
            ) +
            '</p>' +
            button('unlock', t('Reopen it', 'افتحها'), 'lock-open', 'btn primary full'),
        );
        return;
      case 'summary':
        summary();
        return;
      case 'copySummary':
        return copy($('#summaryText').value);
      // Money
      case 'paymentFilter':
        payFilter = key;
        roomPage();
        return;
      case 'copyAddress':
        return copy(room.pay);
      case 'copyAmount':
        return copy(plain(moneyOf(myId()).balance));
      case 'payForm':
        payForm(i);
        return;
      case 'payKind':
        payKind = key;
        document.querySelectorAll('[data-do=payKind]').forEach((x) => {
          x.classList.toggle('active', x.dataset.key === key);
          x.setAttribute('aria-pressed', x.dataset.key === key);
        });
        return;
      case 'savePayment': {
        const amount = C.money($('#payAmount').value);
        C.need(amount, 'amount');
        return savePayment(i, amount, payKind, payKey);
      }
      case 'cashNow':
        return savePayment(i, moneyOf(i).balance, 'cash', C.freshId());
      case 'giveBack':
        return settleExtra('return', i);
      case 'keepCredit':
        return settleExtra('keep', i);
      case 'useCredit':
        return settleExtra('use', i);
      case 'voidAsk': {
        const e = room.payments.find((x) => x.id === key);
        modal(
          t('Cancel this entry?', 'تلغي التسجيل؟'),
          row(named(byId(e.person).name) + ' · ' + KIND()[e.kind], amt(e.amount)) +
            '<p>' +
            t('It stays in the list, marked as cancelled.', 'هيفضل في القايمة ومكتوب عليه ملغي.') +
            '</p>' +
            button(
              'void',
              t('Cancel entry', 'إلغاء التسجيل'),
              'x',
              'btn red full',
              'data-key="' + key + '"',
            ) +
            button('close', t('Keep it', 'سيبه'), '', 'btn light full'),
        );
        return;
      }
      case 'void':
        return update({ action, key });
      case 'remind': {
        const p = byId(i);
        return copy(
          t('Hi ', 'أهلاً ') +
            p.name +
            t(', you have EGP ', '، المتبقي عليك من ') +
            (ar ? room.title + ' هو ' : '') +
            plain(moneyOf(i).balance) +
            (ar ? ' جنيه. شكراً!' : ' left for ' + room.title + '. Thank you!') +
            (room.pay && !demo ? '\nInstaPay · ' + room.pay : '') +
            (p.seat && room.expires > Date.now() ? '\n' + fullLink(p) : ''),
        );
      }
    }
  }
  const twin = (b) =>
    'button[data-do=delta]' +
    ['i', 'd', 'p'].map((k) => (b.dataset[k] ? '[data-' + k + '="' + b.dataset[k] + '"]' : '')).join('');
  async function tap(b) {
    if (busy) {
      // Quick taps on + and − wait their turn instead of being lost.
      if (b.dataset.do === 'delta' && queued.length < 20) queued.push(twin(b));
      return;
    }
    busy = true;
    b.setAttribute('aria-busy', 'true');
    let failed = false;
    try {
      await handle(b);
    } catch (err) {
      failed = true;
      if (current === 'room' && ['changed', 'taken', 'locked', 'joined', 'closed'].includes(err.message)) {
        close();
        await refresh(true);
      }
      if (err.message === 'changed' && current === 'create' && draft.edit && !demo) {
        const fresh = await request('/api/bills/' + room.code).catch(() => null);
        if (fresh) {
          room = fresh;
          draft.rev = fresh.rev;
          // Typed prices are kept unless the bill itself moved on.
          if (fresh.locked || (draft.edit === 'edit' && fresh.edition !== draft.edition)) openRoom(fresh);
        }
      }
      displayError(err);
    } finally {
      b.removeAttribute('aria-busy');
      busy = false;
      if (failed) queued = [];
      const next = queued.length && $(queued.shift());
      if (next && !next.disabled) tap(next);
      else queued = [];
    }
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-do]');
    if (b && !b.disabled) tap(b);
  });
  route();
})();
