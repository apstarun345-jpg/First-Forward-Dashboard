/* v3.125.1068 — one icon set for the whole site.
 * Emoji at the start (or a trailing ↗ / ▾) of buttons, tabs, status labels, card titles, table headers and search boxes become
 * clean line icons. Robot talk, chat bubbles, message text and anything typed by people are never touched.
 * A copy button turns into a green check for a moment after a tap. */
(function () {
  'use strict';
  if (window.FFIconSwap) return;
  const P = {
    copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    ban: '<circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/>',
    truck: '<path d="M1 6h13v10H1z"/><path d="M14 9h4l4 4v3h-8z"/><circle cx="5.5" cy="18.5" r="1.8"/><circle cx="17.5" cy="18.5" r="1.8"/>',
    download: '<path d="M12 4v11"/><path d="M7 10l5 5 5-5"/><path d="M5 20h14"/>',
    upload: '<path d="M12 20V9"/><path d="M7 14l5-5 5 5"/><path d="M5 4h14"/>',
    refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 5v6h-6"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
    alert: '<path d="M12 3l9.5 17h-19z"/><path d="M12 10v4M12 17.5v.5"/>',
    zap: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
    box: '<path d="M21 8l-9-5-9 5v8l9 5 9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>',
    tag: '<path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z"/><circle cx="8" cy="8" r="1.5"/>',
    target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
    belloff: '<path d="M6 16V11a6 6 0 0 1 9.5-4.9M18 11v5l2 2H8"/><path d="M10 20a2 2 0 0 0 4 0M3 3l18 18"/>',
    chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    up: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
    down: '<path d="M3 7l6 6 4-4 8 8"/><path d="M15 17h6v-6"/>',
    briefcase: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
    volume: '<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M17 9a4 4 0 0 1 0 6M19.5 6.5a8 8 0 0 1 0 11"/>',
    mute: '<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M17 9l5 6M22 9l-5 6"/>',
    trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H4a3 3 0 0 0 4 4M16 6h4a3 3 0 0 1-4 4M12 13v4M8 21h8M9 17h6"/>',
    link: '<path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1"/>',
    bot: '<rect x="4" y="8" width="16" height="12" rx="3"/><path d="M12 4v4M9 13v1M15 13v1M9 17h6"/>',
    save: '<path d="M5 3h11l4 4v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path d="M8 3v5h7M8 21v-7h8v7"/>',
    pin: '<path d="M12 21s-7-6.5-7-12a7 7 0 0 1 14 0c0 5.5-7 12-7 12z"/><circle cx="12" cy="9" r="2.5"/>',
    receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
    phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>',
    mobile: '<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>',
    rewind: '<path d="M11 18l-7-6 7-6zM20 18l-7-6 7-6z"/>',
    sheet: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M4 9h16M4 15h16M10 3v18"/>',
    car: '<path d="M5 11l2-5h10l2 5M3 11h18v6H3z"/><circle cx="7" cy="17" r="1.6"/><circle cx="17" cy="17" r="1.6"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
    palette: '<path d="M12 3a9 9 0 0 0 0 18c1 0 1.5-.8 1.5-1.6 0-1.4 1-2.4 2.4-2.4H18a3 3 0 0 0 3-3 9 9 0 0 0-9-9z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10.5" cy="7.5" r="1"/><circle cx="15" cy="8" r="1"/>',
    rocket: '<path d="M5 15c-1 1.5-1.5 4-1.5 4s2.5-.5 4-1.5M9 15l-3-3c1.5-5 6-9 12-9 0 6-4 10.5-9 12z"/><circle cx="14.5" cy="9.5" r="1.5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
    sparkles: '<path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M16 7l3 3"/>',
    eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    message: '<path d="M21 11.5a8.4 8.4 0 0 1-12.4 7.4L3 21l2.1-5.4A8.4 8.4 0 1 1 21 11.5z"/>',
    printer: '<path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M6 14h12v7H6z"/>',
    scale: '<path d="M12 3v18M5 21h14M5 7h14"/><path d="M5 7l-3 7a3 3 0 0 0 6 0zM19 7l-3 7a3 3 0 0 0 6 0z"/>',
    wallet: '<rect x="3" y="6" width="18" height="14" rx="2"/><path d="M3 10h18M16 15h2"/>',
    star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
    activity: '<path d="M3 12h4l3-7 4 14 3-7h4"/>',
    compass: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
    calc: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 12h1M12 12h1M16 12h0M8 16h1M12 16h1M16 16h0"/>',
    shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>',
    bulb: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-4 10.5c.8.8 1 1.5 1 2.5h6c0-1 .2-1.7 1-2.5A6 6 0 0 0 12 3z"/>',
    hash: '<path d="M5 9h14M5 15h14M10 4L8 20M16 4l-2 16"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
    stop: '<rect x="6" y="6" width="12" height="12" rx="1.5"/>',
    pause: '<path d="M8 5v14M16 5v14"/>',
    moon: '<path d="M20 14A8 8 0 1 1 10 4a6.5 6.5 0 0 0 10 10z"/>',
    pencil: '<path d="M4 20l1-5L16 4l4 4L9 19z"/><path d="M14 6l4 4"/>',
    idcard: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="11" r="2"/><path d="M6 16a3 3 0 0 1 6 0M14 10h4M14 14h3"/>',
    cloud: '<path d="M7 18a4.5 4.5 0 0 1-.5-9A6 6 0 0 1 18 8.5 4.5 4.5 0 0 1 17.5 18z"/>',
    eraser: '<path d="M4 16l9-9 6 6-6 6H8z"/><path d="M13 19h7"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14"/>',
    puzzle: '<path d="M9 3h4v3a1.5 1.5 0 0 0 3 0V3h3v6h-3a1.5 1.5 0 0 0 0 3h3v9h-6v-3a1.5 1.5 0 0 0-3 0v3H3v-6h3a1.5 1.5 0 0 0 0-3H3V3h6z"/>',
    crown: '<path d="M3 8l4 4 5-7 5 7 4-4-2 11H5z"/>',
    handshake: '<path d="M2 12l4-4 4 2 3-2 4 1 5 3"/><path d="M6 8v6l5 5 2-2M13 17l2 2 3-3M10 14l3 3"/>',
    arrowdown: '<path d="M12 5v14M6 13l6 6 6-6"/>',
    arrowup: '<path d="M12 19V5M6 11l6-6 6 6"/>',
    arrowright: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    arrowleft: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
    flame: '<path d="M12 21a7 7 0 0 0 7-7c0-4-3-6-4-10-2 2-3 4-3 6-1-1-2-2-2-4-2 2-5 5-5 8a7 7 0 0 0 7 7z"/>',
    sunrise: '<path d="M3 18h18M6 14a6 6 0 0 1 12 0M12 3v4M4.5 7.5l2 2M19.5 7.5l-2 2"/>',
    ruler: '<path d="M3 17L17 3l4 4L7 21z"/><path d="M7 13l2 2M10 10l2 2M13 7l2 2"/>',
    folder: '<path d="M3 6a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/>',
    camera: '<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.5"/>',
    shuffle: '<path d="M3 7h4l10 10h4M3 17h4l3-3M14 10l3-3h4M18 4l3 3-3 3M18 14l3 3-3 3"/>',
    clip: '<path d="M20 11l-8.5 8.5a5 5 0 0 1-7-7L13 4a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L14 7"/>',
    building: '<path d="M4 21V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v16M15 10h4a1 1 0 0 1 1 1v10M3 21h18"/><path d="M8 8h3M8 12h3M8 16h3"/>',
    bank: '<path d="M3 9l9-5 9 5M5 9v9M10 9v9M14 9v9M19 9v9M3 21h18"/>',
    home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    map: '<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z"/><path d="M9 4v14M15 6v14"/>',
    file: '<path d="M6 3h8l5 5v13H6z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 0 1 4.6 1.3c0 1.7-2.1 2-2.1 3.7M12 17.5v.5"/>',
    monitor: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
    radio: '<circle cx="12" cy="12" r="2"/><path d="M7.8 16.2a6 6 0 0 1 0-8.4M16.2 7.8a6 6 0 0 1 0 8.4M5 19a10 10 0 0 1 0-14M19 5a10 10 0 0 1 0 14"/>',
    swap: '<path d="M7 7h13l-3-3M17 17H4l3 3"/>',
    external: '<path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
    chevron: '<path d="M6 9l6 6 6-6"/>',
    undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
    signal: '<path d="M4 20v-3M9 20v-7M14 20V9M19 20V4"/>',
    gift: '<rect x="3" y="8" width="18" height="5" rx="1"/><path d="M5 13v8h14v-8M12 8v13M12 8c-2 0-5-1-5-3s3-2 5 3c2-5 5-5 5-3s-3 3-5 3"/>',
    filter: '<path d="M4 5h16l-6 7.5V19l-4-2v-4.5z"/>',
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    a11y: '<circle cx="12" cy="4.5" r="1.5"/><path d="M4 8l8 1.5L20 8M12 9.5V15M9 21l3-6 3 6"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5"/>',
    pie: '<path d="M21 12A9 9 0 1 1 12 3v9z"/><path d="M15 3.5A9 9 0 0 1 20.5 9H15z"/>',
    flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
    bookmark: '<path d="M6 3h12v18l-6-4-6 4z"/>',
    film: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/>',
    sliders: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>'
  };
  // colour dots: used for status emoji inside labels and tabs, and for the coloured squares and circles
  const DOT = { '🟩': '#16a34a', '🟢': '#16a34a', '🟦': '#2563eb', '🔵': '#2563eb', '🔹': '#2563eb', '🔷': '#2563eb', '🔴': '#dc2626', '🟥': '#dc2626', '🟠': '#ea580c', '🟧': '#ea580c', '🟡': '#d97706', '🟨': '#d97706', '⚪': '#94a3b8', '⚫': '#334155', '🟣': '#64748b', '🟤': '#92400e' };
  const STATUS_DOT = { '⏳': '#d97706', '✅': '#16a34a', '☑': '#16a34a', '✔': '#16a34a', '🚚': '#0e7490', '🛵': '#2563eb', '⛔': '#dc2626', '🚫': '#dc2626', '❌': '#dc2626', '↩': '#dc2626', '⚠': '#d97706', '🚨': '#dc2626', '🔥': '#dc2626', '📗': '#16a34a', '🔁': '#64748b' };
  const MAP = {};
  const set = (name, list) => list.split(' ').forEach((e) => { MAP[e] = name; });
  set('copy', '📋 📑'); set('check', '✅ ✓ ✔ ☑'); set('x', '✕ ❌ ✖ ×'); set('ban', '⛔ 🚫'); set('truck', '🚚 🚛 🛵');
  set('download', '⬇ 📥'); set('upload', '📤'); set('refresh', '↻ 🔄 🔁 ↺ ⟳'); set('search', '🔎 🔍'); set('alert', '⚠ 🚨 ❗');
  set('zap', '⚡'); set('box', '📦'); set('tag', '🏷'); set('target', '🎯'); set('clock', '⏳ ⏰ 🕒 🕘 ⏱ ⌛ 🕐');
  set('users', '👥'); set('user', '👤 🧑 🧍 🧓 👨 👩'); set('calendar', '📅 🗓 📆'); set('bell', '🔔'); set('belloff', '🔕 📴');
  set('chart', '📊'); set('up', '📈'); set('down', '📉'); set('briefcase', '💼'); set('globe', '🌐'); set('volume', '🔊 🔉 🔈'); set('mute', '🔇');
  set('trophy', '🏆 🥇 🥈 🥉 🏅'); set('link', '🔗'); set('bot', '🤖'); set('save', '💾'); set('pin', '📍 📌'); set('receipt', '🧾');
  set('phone', '📞 ☎'); set('mobile', '📱 📲'); set('rewind', '⏪'); set('sheet', '📗 📒'); set('car', '🚗 🚙'); set('settings', '⚙ 🎛 🛠 🔧');
  set('palette', '🎨'); set('rocket', '🚀'); set('plus', '➕'); set('mic', '🎙 🎤'); set('sparkles', '🎉 ✨ 🎊'); set('lock', '🔒 🔐'); set('key', '🔑');
  set('eye', '👁 👀'); set('message', '💬 🗣'); set('printer', '🖨'); set('scale', '⚖'); set('wallet', '💰 💸 💵'); set('star', '⭐ 🌟');
  set('activity', '🩺'); set('compass', '🧭'); set('calc', '🧮'); set('shield', '🛡'); set('bulb', '💡 🧠'); set('hash', '🔢 🔠');
  set('mail', '📧 ✉ 📨 📮'); set('stop', '⏹'); set('pause', '⏸'); set('pencil', '📝 ✏'); set('idcard', '🪪 📇');
  set('cloud', '☁'); set('eraser', '🧹'); set('trash', '🗑'); set('puzzle', '🧩'); set('crown', '👑'); set('handshake', '🤝');
  set('arrowdown', '🔻 ⬇️'); set('arrowup', '🔺 ⬆'); set('arrowright', '👉 ➡'); set('flame', '🔥'); set('sunrise', '🌅');
  set('ruler', '📐'); set('folder', '🗂 📂 📁'); set('camera', '📷 📸'); set('shuffle', '🔀'); set('clip', '📎'); set('building', '🏬 🏢');
  set('bank', '🏦'); set('home', '🏠 🏡'); set('map', '🗺'); set('file', '📄 📜 🧾'); set('help', '❓ ❔'); set('monitor', '🖥 💻 🪟');
  set('radio', '📡 🛰'); set('swap', '↔ 🔃'); set('external', '↗'); set('chevron', '▾ ▼'); set('undo', '↩'); set('signal', '📶');
  set('gift', '🎁'); set('filter', '🔽'); set('grid', '🔲 ▦'); set('menu', '☰'); set('pie', '🍩 🥧'); set('flag', '🚩 🏁'); set('bookmark', '🔖'); set('film', '🎬 🎞'); set('sliders', '🎚'); set('activity', '🩺 🚦'); set('eye', '👁 👀 🕵'); set('truck', '🚚 🚛 🛵 🛻'); set('sparkles', '🎉 ✨ 🎊 🆕'); set('building', '🏬 🏢 🏭'); set('clock', '⏳ ⏰ 🕒 🕘 ⏱ ⌛ 🕐 🕰'); set('map', '🗺 🛣'); set('swap', '↔ 🔃 ⚔'); set('a11y', '♿'); set('sun', '☀ 🌞'); set('moon', '🌙 😴 💤');
  const svg = (name, extra) => `<svg class="ic${extra ? ` ${extra}` : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${P[name]}</svg>`;
  const dot = (c, extra) => `<i class="ic-dot${extra ? ` ${extra}` : ''}" style="--c:${c}" aria-hidden="true"></i>`;

  const MEDAL = { '🥇': '#d4a017', '🥈': '#8a94a6', '🥉': '#b26a3c' };
  const EMO = /(?:(?![©®™])\p{Extended_Pictographic}|[↻↺⟳↔↩⬇⬆➡✓✔✕✖☑☰▦♿])(?:\uFE0F|\u200D\p{Extended_Pictographic}\uFE0F?|[\u{1F3FB}-\u{1F3FF}])*/gu;
  const ANY = /(?:(?![©®™])\p{Extended_Pictographic}|[↻↺⟳↔↗↩⬇⬆➡▾▼✓✔✕✖☑☰▦♿])/u;
  const TAIL = /\s*([↗▾▼])\uFE0F?\s*$/u;
  const base = (e) => e.replace(/[\uFE0F\u200D].*$/u, '').replace(/[\u{1F3FB}-\u{1F3FF}]/gu, '');
  const SKIP = 'textarea, pre, code, script, style, svg, noscript, [contenteditable="true"], [contenteditable=""], .no-icon, [data-no-icon], [class*="mascot"], .ffm-root, [class*="chat"], [class*="bubble"], [class*="speech"], [class*="robot"], .wa-preview, [class*="wa-text"], [class*="msg-text"], .message-text, .ai-answer, .ax-answer, .ax-reply, .tg-preview, [class*="notify-body"], .toast-body, [class*="copy-preview"], [class*="cp-text"]';
  const DOTTY = '.badge, [class*="badge"], .chip, [class*="chip"], [role="tab"], [data-ix-tab], .pill, [class*="pill"], .seg button, [data-ix-tabs] button, [class*="filter"] button, [class*="tab"]';
  const isSkip = (el) => { if (!el) return true; const m = el.closest(SKIP); return !!m && m !== document.documentElement && m !== document.body; };

  /** every emoji in a visible text node becomes a line icon or a colour dot; ↗ / ▾ at the end become small icons */
  function fixText(t) {
    const v = t.nodeValue; if (!v || !ANY.test(v)) return;
    const holder = t.parentElement; if (isSkip(holder)) return;
    if (holder.tagName === 'OPTION' || holder.tagName === 'TITLE') {   // a select can only hold plain text
      const s2 = v.replace(/^\s*/, '').replace(EMO, (e, i) => (i === 0 ? '' : e)).replace(/^\s+/, '');
      if (s2.trim() && s2 !== v) t.nodeValue = s2; return;
    }
    const dotty = !!holder.closest(DOTTY);
    const whole = (holder.textContent || '').replace(EMO, '').trim() === '' && holder.childNodes.length === 1;
    const parts = []; let last = 0, changed = false, m;
    EMO.lastIndex = 0;
    while ((m = EMO.exec(v))) {
      const e = base(m[0]); let html = '';
      if (MEDAL[e]) html = `<svg class="ic" style="color:${MEDAL[e]}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P.trophy}</svg>`;
      else if (DOT[e]) html = dot(DOT[e]);
      else if (dotty && STATUS_DOT[e]) html = dot(STATUS_DOT[e]);
      else if (MAP[e] || MAP[m[0]]) html = svg(MAP[e] || MAP[m[0]]);
      else if (!whole && m.index === v.search(/\S/)) html = ' ';      // an unknown emoji in front of words is dropped
      else continue;                                                   // otherwise it stays as it is
      parts.push(v.slice(last, m.index), { html }); last = m.index + m[0].length; changed = true;
    }
    let rest = v.slice(last), tail = '';
    const tm = rest.match(TAIL);
    if (tm && (v.slice(0, v.length - tm[0].length).replace(EMO, '').trim())) { tail = svg(MAP[tm[1]], 'ic-tail'); rest = rest.slice(0, tm.index); changed = true; }
    if (!changed) return;
    parts.push(rest);
    const frag = document.createDocumentFragment(); const tmp = document.createElement('span');
    parts.forEach((x, i) => {
      if (typeof x === 'string') { const txt = i === 0 ? x : x; if (txt) frag.appendChild(document.createTextNode(txt)); return; }
      if (x.html === ' ') return;
      tmp.innerHTML = x.html; const el = tmp.firstChild;
      const after = parts[i + 1]; if (typeof after === 'string' && after.trim()) el.classList.add('ic-lead');
      frag.appendChild(el);
    });
    // tidy the space after a removed or replaced emoji
    const first = frag.firstChild; if (first && first.nodeType === 3 && !first.nodeValue.trim()) frag.removeChild(first);
    for (const n of Array.from(frag.childNodes)) if (n.nodeType === 3 && n.previousSibling && n.previousSibling.nodeType === 1) n.nodeValue = n.nodeValue.replace(/^\s+/, '');
    if (tail) { tmp.innerHTML = tail; frag.appendChild(tmp.firstChild); }
    // icon and words stay one piece: in a flex or grid box they would otherwise be pulled apart (space-between, gap, columns)
    const grp = document.createElement('span'); grp.className = 'ic-grp'; grp.appendChild(frag);
    t.parentNode.replaceChild(grp, t);
  }
  function fixPlaceholder(el) {
    const p = el.getAttribute('placeholder'); if (!p) return; const h = p.match(/^\s*((?:(?![©®™])\p{Extended_Pictographic})[\uFE0F]?)\s*/u); if (!h) return;
    const e = base(h[1]); el.setAttribute('placeholder', p.slice(h[0].length));
    if (MAP[e] === 'search') el.classList.add('ic-search-in');
  }
  function scan(root) {
    if (!root) return;
    if (root.nodeType === 3) { fixText(root); return; }
    if (root.nodeType !== 1 || isSkip(root)) return;
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (ANY.test(n.nodeValue) ? 1 : 3) });
    const list = []; let n; while ((n = w.nextNode())) list.push(n);
    list.forEach(fixText);
    if (root.matches('input[placeholder], textarea[placeholder]')) fixPlaceholder(root);
    root.querySelectorAll('input[placeholder], textarea[placeholder]').forEach(fixPlaceholder);
  }
  let queue = new Set(), busy = false;
  const flush = () => { busy = false; const q = queue; queue = new Set(); q.forEach((el) => { if (el.isConnected) scan(el); }); };
  const push = (el) => { if (!el) return; queue.add(el); if (!busy) { busy = true; (window.requestAnimationFrame || setTimeout)(flush); } };
  function start() {
    scan(document.body);
    new MutationObserver((recs) => {
      for (const r of recs) {
        if (r.type === 'characterData') { push(r.target); continue; }
        if (r.type === 'attributes') { push(r.target); continue; }
        if (r.addedNodes.length) { for (const a of r.addedNodes) push(a); }
      }
    }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['placeholder'] });
  }
  // a copy button shows a green check for a moment after a tap
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-copy], .cp-btn, [data-copy-text], .copy-btn'); if (!b || b.classList.contains('ic-done')) return;
    setTimeout(() => {
      const ic = b.querySelector('svg.ic'); if (!ic) return; const keep = ic.outerHTML;
      ic.outerHTML = svg('check', ic.classList.contains('ic-lead') ? 'ic-lead' : ''); b.classList.add('ic-done');
      setTimeout(() => { const now = b.querySelector('svg.ic'); if (now) now.outerHTML = keep; b.classList.remove('ic-done'); }, 1600);
    }, 0);
  }, true);
  window.FFIconSwap = { svg, scan, names: Object.keys(P) };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
