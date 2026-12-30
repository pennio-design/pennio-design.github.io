/* What is on sale, read from classes/config.json. The one place that decides whether a Pay button may show.
   Used by the class page and by the app. The app itself is free and nothing in it is ever locked.

   To open a class, fill in every field under "class" in config.json:
     title   "Turn your drawing into 3D"
     make    what people will have made by the end, one or two sentences
     starts  "2027-02-06T16:00:00+01:00"   date and time, +01:00 is Nigeria
     length  "Two hours a week, four weeks"
     price   "₦..."                        the full price, as it is charged
     refund  how refunds work, in plain words
     pay     the Paystack page link, https://paystack.shop/pay/... or https://paystack.com/pay/...
   "full": true closes it. When the start time passes it closes by itself. Leave anything out and the page keeps the waiting list.
   "support": the Paystack page link for gifts. Empty means no support button anywhere.
   Only the public page link goes here. A Paystack SECRET KEY must never be put in this repository. */
(function () {
  'use strict';
  var NEED = ['title', 'make', 'starts', 'length', 'price', 'refund', 'pay'], base = document.currentScript.src, got = null;
  function safe(u) { try { var x = new URL(u); return x.protocol === 'https:' && /^(www\.)?paystack\.(com|shop)$/.test(x.hostname) && x.pathname.length > 1 ? x.href : ''; } catch (e) { return ''; } }
  function check(j, now) {
    var c = (j && j['class']) || {}, miss = NEED.filter(function (k) { return !String(c[k] || '').trim(); }), t = Date.parse(c.starts);
    if (miss.indexOf('starts') < 0 && isNaN(t)) miss.push('starts (not a date)'); if (miss.indexOf('pay') < 0 && !safe(c.pay)) miss.push('pay (not a Paystack link)');
    return { state: miss.length ? 'list' : c.full ? 'full' : t <= now ? 'past' : 'open', cls: c, pay: safe(c.pay), missing: miss.length < NEED.length ? miss : [], support: safe(j && j.support) };
  }
  window.PJOffers = { check: check, read: function () {
    return got || (got = fetch(new URL('./config.json', base).href).then(function (r) { if (!r.ok) throw Error(r.status); return r.json(); }).catch(function () { got = null; return {}; }).then(function (j) { var o = check(j, Date.now()); if (o.missing.length) console.warn('Class not opened. Missing: ' + o.missing.join(', ')); return (window.PJOffers.now = o); }));
  } };
})();
