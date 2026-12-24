/* 🏦 v3.125.1019 — NPCI bank ID → bank name. NPCI only sends the ID, which is the bank's RuPay / AePS issuer number.
   First group: IDs seen on real tags, each checked. Second: the same banks' other issuer numbers. An ID that is not here stays a number, never a guess. */
window.FF = window.FF || {};
(function (FF) {
  'use strict';
  const LIST = {
    'IDFC FIRST Bank': '608116 608117', 'HDFC Bank': '607318 607152', 'ICICI Bank': '607417 508534', 'State Bank of India': '606986 607094', 'Axis Bank': '607569 607153', 'Kotak Mahindra Bank': '607469 607420 607421',
    'Paytm Payments Bank': '608032', 'IndusInd Bank': '608266 608268 607189', 'Bank of Baroda': '652151 606985',
    'IDBI Bank': '607095', 'Yes Bank': '607618', 'Punjab National Bank': '607027', 'Union Bank of India': '607161', 'Canara Bank': '607396', 'Central Bank of India': '607264', 'Bank of India': '508505', 'Bank of Maharashtra': '607387',
    'Indian Bank': '607105', 'Indian Overseas Bank': '607126', 'UCO Bank': '607066', 'Federal Bank': '607363', 'South Indian Bank': '607439', 'Karur Vysya Bank': '508662', 'City Union Bank': '607324', 'Karnataka Bank': '607270',
    'Jammu & Kashmir Bank': '607440', 'RBL Bank': '607393', 'Tamilnad Mercantile Bank': '607187', 'Equitas Small Finance Bank': '508998', 'AU Small Finance Bank': '608087', 'Fino Payments Bank': '608001', 'India Post Payments Bank': '608314', 'Saraswat Bank': '652150', 'Airtel Payments Bank': '990320'
  };
  const BY = {}; Object.keys(LIST).forEach((n) => LIST[n].split(' ').forEach((id) => { BY[id] = n; }));
  FF.npciBank = (id) => BY[String(id == null ? '' : id).trim()] || '';
})(window.FF);
