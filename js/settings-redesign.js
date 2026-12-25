// Groups the settings menu and describes each item. Only adds headings and text; clicks work as before.
(function () {
  'use strict';
  var GROUPS = [
    ['Your account', { profile: 'Name, photo and bio', security: 'Password, two-step and devices', privacy: 'Who can see and contact you', settingsAccountSwitcher: 'Use another account on this device' }],
    ['Messaging', { chat: 'Messages, media and history', friends: 'Requests and blocked people', groups: 'Invites and group behaviour', status: 'Who sees your updates' }],
    ['This app', { notifications: 'Sounds and alerts', appearance: 'Theme, colours and text', storage: 'Data and space used', mood: 'How your mood is shown', backup: 'Save or recover your data', advanced: 'Other technical options' }],
    ['Help and legal', { 'menu-help': 'Answers to common questions', 'menu-contact-us': 'Reach the support team', 'menu-terms': 'The rules and your data', 'menu-privacy-cookies': 'Cookie and data choices' }],
    ['Sign out or delete', { 'menu-logout': 'Sign out on this device', danger: 'Actions that cannot be undone' }]
  ];
  var menu = document.getElementById('settingsMenu');
  if (!menu) return;
  var observer = new MutationObserver(arrange);
  function keyOf(el) { return el.getAttribute('data-section') || el.id; }
  function visible(el) { return el.style.display !== 'none' && !el.hidden && !el.classList.contains('hidden') && !el.classList.contains('sr-hide'); }
  function arrange() {
    observer.disconnect();
    var items = Array.prototype.slice.call(menu.querySelectorAll('.menu-item'));
    var byKey = {}; items.forEach(function (i) { byKey[keyOf(i)] = i; });
    menu.querySelectorAll('.sr-group').forEach(function (h) { h.remove(); });
    var used = [];
    GROUPS.forEach(function (group) {
      var members = Object.keys(group[1]).filter(function (k) { return byKey[k]; }).map(function (k) {
        var el = byKey[k], text = el.querySelector('.menu-text');
        if (text && !text.querySelector('.sr-desc')) {
          var d = document.createElement('span'); d.className = 'sr-desc'; d.textContent = group[1][k]; text.appendChild(d);
        }
        used.push(el); return el;
      });
      place(group[0], members);
    });
    place('', items.filter(function (i) { return used.indexOf(i) === -1; }));
    observer.observe(menu, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class', 'hidden'] });
  }
  function place(title, members) {
    if (!members.length) return;
    var shown = members.filter(visible);
    if (shown.length && title) {
      var h = document.createElement('div'); h.className = 'sr-group'; h.setAttribute('role', 'heading'); h.setAttribute('aria-level', '2'); h.textContent = title;
      menu.appendChild(h);
    }
    members.forEach(function (el) {
      el.classList.toggle('sr-first', el === shown[0] || (!title && visible(el)));
      el.classList.toggle('sr-last', el === shown[shown.length - 1] || (!title && visible(el)));
      menu.appendChild(el);
    });
  }
  var search = document.getElementById('settingsSearch');
  function filter() {
    var q = search.value.trim().toLowerCase();
    menu.querySelectorAll('.menu-item').forEach(function (el) {
      el.classList.toggle('sr-hide', !!q && el.textContent.toLowerCase().indexOf(q) === -1);
    });
    arrange();
  }
  if (search) {
    search.addEventListener('input', filter);
    var clear = document.getElementById('searchClear');
    if (clear) clear.addEventListener('click', function () { setTimeout(filter, 0); });
  }
  arrange();
})();
