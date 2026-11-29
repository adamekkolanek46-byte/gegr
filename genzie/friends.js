(() => {
'use strict';
const $ = id => document.getElementById(id);
const token = () => localStorage.getItem('genzie.board.session') || '';
const report = message => { $('board-status').textContent = message; };
let account, version = 0;
const call = (op,input='',id=null) => window.GenzieAPI(op,token(),input,id);
const friendSearch = $('friend-search');
const friendResult = $('friend-search-result');
const normalizeNick = value => value.trim().toLocaleLowerCase('pl').normalize('NFD')
 .replace(/\p{M}/gu, '').replace(/ł/g, 'l');
function filterFriends() {
 const query = normalizeNick(friendSearch.value);
 let matches = 0;
 for (const row of $('friend-list').children) {
  row.hidden = query ? !row.dataset.nick.includes(query) : row.dataset.state === 'none';
  if (!row.hidden) matches++;
 }
 friendResult.textContent = matches ? '' : query
  ? 'Nie znaleziono osoby o takim pseudonimie.'
  : 'Wpisz pseudonim, aby znaleźć i zaprosić znajomego.';
}
friendSearch.addEventListener('input', filterFriends);
const button = (label, action) => {
 const item = document.createElement('button');
 item.type = 'button';
 item.textContent = label;
 item.onclick = async () => {
  item.disabled = true;
  try { await action(); } catch (error) { report(error.message); }
  finally { item.disabled = false; }
 };
 return item;
};
async function refresh() {
 const stamp = ++version;
 const credential = token();
 const friends = await call('friends');
 if (stamp !== version || credential !== token() || !account) return;
 const canEdit = !account.suspended_until;
 $('friend-list').replaceChildren(...friends.people.map(person => {
  const row = document.createElement('li');
  row.dataset.nick = normalizeNick(person.nick);
  row.dataset.state = person.state;
  const labels = {none:'',sent:' — zaproszenie wysłane',received:' — zaprasza Cię',friend:' — znajomy'};
  row.textContent = person.nick+labels[person.state]+' ';
  const action = (op,label) => button(label,async () => {
   await call(op,'',person.id);
   await refresh();
  });
  if (canEdit) {
   if (person.state==='none') row.append(action('friend_request','Zaproś'));
   if (person.state==='received') row.append(action('friend_accept','Akceptuj'),action('friend_remove','Odrzuć'));
   if (person.state==='sent') row.append(action('friend_remove','Cofnij zaproszenie'));
   if (person.state==='friend') row.append(action('friend_remove','Usuń ze znajomych'));
  }
  return row;
 }));
 filterFriends();
}
window.addEventListener('genzie:account', event => {
 account = event.detail;
 version++;
 $('friend-panel').hidden = !account;
 $('friends-locked').hidden = !!account;
 $('friend-list').replaceChildren();
 friendSearch.value = '';
 friendResult.textContent = '';
 report('');
 if (account) refresh().catch(error => { if (account) report(error.message); });
});
})();
