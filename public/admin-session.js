// Remove the old browser-stored password when upgrading this tab.
try { sessionStorage.removeItem('pcbr-admin-token'); } catch {}
let adminSession=Symbol();
let allMessages=[];
const loginBox=document.getElementById('loginBox'),dashboard=document.getElementById('dashboard');
const loginStatus=document.getElementById('loginStatus'),adminStatus=document.getElementById('adminStatus');

function fmt(iso){try{return new Intl.DateTimeFormat('ar',{dateStyle:'short',timeStyle:'short'}).format(new Date(iso));}catch{return iso||'';}}
function headers(){return {'x-pcbr-csrf':'1','content-type':'application/json'};}
async function api(path,options={}){const r=await fetch(path,{...options,headers:{...headers(),...(options.headers||{})},cache:'no-store'});let data={};try{data=await r.json();}catch{}if(!r.ok){const err=new Error(data.error||'تعذر تنفيذ الطلب.');err.status=r.status;throw err;}return data;}
function showLogin(message=''){loginBox.classList.remove('hidden');dashboard.classList.add('hidden');loginStatus.textContent=message;allMessages=[];document.getElementById('allMessages').replaceChildren();document.getElementById('reportedList').replaceChildren();}
function showDashboard(){loginBox.classList.add('hidden');dashboard.classList.remove('hidden');}
function card(m,reported=false){const article=document.createElement('article');article.className='adminCard'+(reported?' reported':'');const top=document.createElement('div');top.className='adminTop';const name=document.createElement('strong');name.textContent=m.name||'بدون اسم';const cat=document.createElement('span');cat.className='brandTag';cat.textContent=m.category||'عام';top.append(name,cat);if(m.reportCount>0){const badge=document.createElement('span');badge.className='reportBadge';badge.textContent=`${m.reportCount} بلاغ`;top.append(badge);}const time=document.createElement('time');time.textContent=fmt(m.time);top.append(time);const text=document.createElement('p');text.className='adminText';text.textContent=m.text||'';const actions=document.createElement('div');actions.className='adminActions';const open=document.createElement('a');open.className='softBtn';open.href='/community#msg-'+encodeURIComponent(m.id);open.target='_blank';open.rel='noopener';open.textContent='فتح في الغرفة';const del=document.createElement('button');del.type='button';del.className='dangerBtn';del.textContent='حذف الرسالة';del.addEventListener('click',()=>deleteMessage(m.id));actions.append(open);if(m.reportCount>0){const dismiss=document.createElement('button');dismiss.type='button';dismiss.className='softBtn';dismiss.textContent='تجاهل البلاغ';dismiss.addEventListener('click',()=>dismissReport(m.id));actions.append(dismiss);}actions.append(del);article.append(top,text,actions);return article;}
function renderAll(){const term=document.getElementById('messageSearch').value.trim().toLowerCase();const list=allMessages.filter(m=>!term||`${m.name} ${m.text} ${m.category}`.toLowerCase().includes(term)).slice().reverse();const root=document.getElementById('allMessages');root.replaceChildren(...(list.length?list.map(m=>card(m,false)):[Object.assign(document.createElement('div'),{className:'emptyState',textContent:'لا توجد رسائل مطابقة.'})]));}
function renderReported(list){const root=document.getElementById('reportedList');root.replaceChildren(...(list.length?list.map(m=>card(m,true)):[Object.assign(document.createElement('div'),{className:'emptyState',textContent:'لا توجد بلاغات معلقة.'})]));}
async function loadOverview(){const requestedSession=adminSession;adminStatus.textContent='جاري التحديث...';try{const data=await api('/api/admin/overview');if(!requestedSession||adminSession!==requestedSession)return;allMessages=Array.isArray(data.messages)?data.messages:[];document.getElementById('messagesCount').textContent=Number(data.summary?.messages||0).toLocaleString('ar');document.getElementById('reportedCount').textContent=Number(data.summary?.reportedMessages||0).toLocaleString('ar');document.getElementById('reportsCount').textContent=Number(data.summary?.totalReports||0).toLocaleString('ar');renderReported(Array.isArray(data.reported)?data.reported:[]);renderAll();document.getElementById('adminPassword').value='';showDashboard();adminStatus.textContent='تم التحديث.';}catch(err){if(adminSession!==requestedSession)return;if(err.status===401){adminSession=null;showLogin();}else if(err.status===429||err.status===503){adminSession=null;showLogin(err.message);}else{adminStatus.textContent=err.message;if(dashboard.classList.contains('hidden'))loginStatus.textContent=err.message;}}}
async function deleteMessage(id){if(!confirm('هل تريد حذف هذه الرسالة نهائيًا؟'))return;adminStatus.textContent='جاري حذف الرسالة...';try{await api('/api/admin/delete-message',{method:'POST',body:JSON.stringify({id})});await loadOverview();adminStatus.textContent='تم حذف الرسالة.';}catch(err){adminStatus.textContent=err.message;}}
async function dismissReport(id){if(!confirm('تجاهل كل البلاغات الحالية على هذه الرسالة؟'))return;adminStatus.textContent='جاري تجاهل البلاغ...';try{await api('/api/admin/dismiss-report',{method:'POST',body:JSON.stringify({id})});await loadOverview();adminStatus.textContent='تم تجاهل البلاغ.';}catch(err){adminStatus.textContent=err.message;}}
const passwordInput = document.getElementById('adminPassword');
const loginForm = document.getElementById('loginForm');
let loginPending = false;
loginForm.addEventListener('submit', async event => {
  event.preventDefault();
  const password = passwordInput.value.trim();
  passwordInput.value = '';
  if (!password || loginPending) return;
  loginPending = true;
  loginStatus.textContent = 'جاري التحقق...';
  try {
    await api('/api/admin/session/login', {method:'POST', headers:{authorization:'Bearer '+password}});
    adminSession = Symbol();
    await loadOverview();
  } catch (error) {
    showLogin(error.message);
  } finally {
    loginPending = false;
  }
});
const logoutButton = document.getElementById('logoutBtn');
logoutButton.addEventListener('click', async () => {
  logoutButton.disabled = true;
  try {
    await api('/api/admin/session/logout', {method:'POST'});
    adminSession = null;
    passwordInput.value = '';
    showLogin('تم تسجيل الخروج.');
  } catch (error) {
    adminStatus.textContent = error.message;
  } finally {
    logoutButton.disabled = false;
  }
});
document.getElementById('messageSearch').addEventListener('input', renderAll);
loadOverview();
