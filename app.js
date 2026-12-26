const P_ID = "qaabvryphkqksslyswhl";
const P_DOM = "supabase.co";
const SUPABASE_URL = "https://" + P_ID + "." + P_DOM;
const SUPABASE_KEY = "sb_publishable_G6K6a0JBPJ_wimPEnbk26A_Ro_ACkB0";
const CREATOR_EMAIL = "olenicoww123gamil.com@gmail.com";

let db = null, currentUser = null, currentProfile = null, currentPerms = {};
let allChats = [], allRanks = [], activeFolder = "all", activeChat = null, isRegisterMode = false;

function getDb() {
  if (db) return db;
  if (!window.supabase) throw new Error("Не загружен файл supabase.min.js");
  db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
  return db;
}

function toggleTheme(forceDark) {
  const isDark = typeof forceDark === "boolean" ? forceDark : !document.body.classList.contains("dark");
  document.body.classList.toggle("dark", isDark);
  localStorage.setItem("prime_dark", isDark ? "1" : "0");
  const chk = document.getElementById("set-dark-theme");
  if (chk) chk.checked = isDark;
}

function openDrawer() { document.getElementById("side-drawer").classList.add("open"); document.getElementById("drawer-backdrop").classList.remove("hidden"); }
function closeDrawer() { document.getElementById("side-drawer").classList.remove("open"); document.getElementById("drawer-backdrop").classList.add("hidden"); }

function openModal(id, extra) {
  if (id === "modal-admin" && !currentPerms.can_admin_panel) return alert("⛔ Доступ только для рангов с правами Админ-панели.");
  document.getElementById(id).classList.remove("hidden");
  if (id === "modal-create-chat") {
    document.getElementById("create-chat-type").value = extra || "group";
    document.getElementById("create-chat-heading").textContent = extra === "channel" ? "Создать канал" : "Создать группу";
  }
  if (id === "modal-folders") renderCustomFoldersManager();
  if (id === "modal-bots") loadMyBots();
  if (id === "modal-new-dm") searchPeopleAndBots();
  if (id === "modal-admin") loadAdminPanel();
}
function closeModal(id) { document.getElementById(id).classList.add("hidden"); }

window.addEventListener("DOMContentLoaded", async () => {
  if (localStorage.getItem("prime_dark") === "1") toggleTheme(true);
  const statusEl = document.getElementById("db-status");
  try {
    const client = getDb();
    statusEl.textContent = "✅ База Prime подключена";
    const { data: { session } } = await client.auth.getSession();
    if (session?.user) { currentUser = session.user; await enterApp(); }
  } catch (e) { statusEl.textContent = "❌ " + e.message; }
});

document.getElementById("toggle-auth-mode").onclick = () => {
  isRegisterMode = !isRegisterMode;
  document.getElementById("register-fields").classList.toggle("hidden", !isRegisterMode);
  document.getElementById("auth-submit-btn").textContent = isRegisterMode ? "Создать аккаунт Prime" : "Войти в Prime";
  document.getElementById("toggle-auth-mode").textContent = isRegisterMode ? "Уже есть аккаунт? Войти" : "Нет аккаунта? Зарегистрироваться";
};

document.getElementById("auth-form").onsubmit = async (e) => {
  e.preventDefault();
  const email = document.getElementById("auth-email").value.trim();
  const password = document.getElementById("auth-pass").value;
  const errEl = document.getElementById("auth-error");
  errEl.textContent = "Подключение...";
  try {
    const client = getDb();
    if (isRegisterMode) {
      const displayName = document.getElementById("auth-name").value.trim() || "Пользователь Prime";
      let username = document.getElementById("auth-username").value.trim().replace(/^@/, "").toLowerCase() || ("user_" + Math.floor(1000 + Math.random() * 9000));
      const { count } = await client.from("profiles").select("*", { count: "exact", head: true });
      const isCreator = (count === 0) || (email.toLowerCase() === CREATOR_EMAIL);
      const { data, error } = await client.auth.signUp({ email, password });
      if (error) throw error;
      if (data.user) {
        currentUser = data.user;
        await client.from("profiles").upsert({ id: data.user.id, email, display_name: displayName, username, is_admin: isCreator, is_premium: isCreator, rank_name: isCreator ? "Создатель" : "Участник" });
        await enterApp();
      }
    } else {
      const { data, error } = await client.auth.signInWithPassword({ email, password });
      if (error) throw error;
      currentUser = data.user;
      await enterApp();
    }
  } catch (err) {
    errEl.textContent = err.message.includes("fetch") ? "Ошибка сети (проверьте, что DNS в телефоне стоит на Авто)" : err.message;
  }
};

async function enterApp() {
  const client = getDb();
  let { data: prof } = await client.from("profiles").select("*").eq("id", currentUser.id).maybeSingle();
  const isCreatorEmail = (currentUser.email || "").toLowerCase() === CREATOR_EMAIL;
  if (!prof) {
    const { count } = await client.from("profiles").select("*", { count: "exact", head: true });
    const isCreator = (count === 0) || isCreatorEmail;
    const u = (currentUser.email || "user").split("@")[0].replace(/[^a-zA-Z0-9_]/g, "");
    const { data: created } = await client.from("profiles").upsert({ id: currentUser.id, email: currentUser.email, display_name: isCreator ? "Denis" : (u || "User"), username: isCreator ? "creator" : (u || "u_" + Date.now().toString().slice(-4)), is_admin: isCreator, is_premium: isCreator, rank_name: isCreator ? "Создатель" : "Участник" }).select().single();
    prof = created || { id: currentUser.id, email: currentUser.email, display_name: "Denis", username: "creator", is_admin: isCreator, is_premium: isCreator, rank_name: "Создатель" };
  } else if (isCreatorEmail && !prof.is_admin) {
    await client.from("profiles").update({ is_admin: true, is_premium: true, rank_name: "Создатель" }).eq("id", currentUser.id);
    prof.is_admin = true; prof.is_premium = true; prof.rank_name = "Создатель";
  }
  if (prof.is_banned) {
    await client.auth.signOut(); alert("🚫 Ваш аккаунт заблокирован администратором Prime."); location.reload(); return;
  }
  currentProfile = prof;
  const { data: ranks } = await client.from("ranks").select("*");
  allRanks = ranks || [];
  const rObj = allRanks.find(r => r.name === (prof.rank_name || "Участник")) || {};
  currentPerms = prof.is_admin ? { can_admin_panel: true, can_ban: true, can_give_premium: true, can_manage_ranks: true } : { can_admin_panel: !!rObj.can_admin_panel, can_ban: !!rObj.can_ban, can_give_premium: !!rObj.can_give_premium, can_manage_ranks: !!rObj.can_manage_ranks };

  document.getElementById("auth-screen").classList.add("hidden");
  document.getElementById("main-screen").classList.remove("hidden");
  syncProfileUI(); renderFolderTabs(); await loadChats();
}

function setAvatarEl(el, url, name) {
  if (!el) return;
  if (url) { el.style.backgroundImage = `url('${url}')`; el.textContent = ""; }
  else { el.style.backgroundImage = "none"; el.textContent = (name || "P").charAt(0).toUpperCase(); }
}

function syncProfileUI() {
  const verified = !!(currentProfile.is_premium || currentProfile.is_admin || currentPerms.can_admin_panel);
  document.getElementById("drawer-name").textContent = currentProfile.display_name || "Пользователь";
  document.getElementById("drawer-username").textContent = "@" + (currentProfile.username || "user");
  document.getElementById("drawer-verified").classList.toggle("hidden", !verified);
  document.getElementById("header-verified").classList.toggle("hidden", !verified);
  document.getElementById("drawer-admin-btn").classList.toggle("hidden", !currentPerms.can_admin_panel);

  const rankText = currentProfile.rank_name || (currentProfile.is_admin ? "Создатель" : "Участник");
  document.getElementById("drawer-rank-pill").textContent = currentProfile.custom_status ? `${rankText} • ${currentProfile.custom_status}` : rankText;
  setAvatarEl(document.getElementById("drawer-avatar"), currentProfile.avatar_url, currentProfile.display_name);
  setAvatarEl(document.getElementById("settings-avatar-preview"), currentProfile.avatar_url, currentProfile.display_name);

  document.getElementById("set-my-id").value = currentProfile.id || "";
  document.getElementById("set-name").value = currentProfile.display_name || "";
  document.getElementById("set-username").value = currentProfile.username || "";
  document.getElementById("set-bio").value = currentProfile.bio || "";
  document.getElementById("set-status").value = currentProfile.custom_status || "";
  document.getElementById("set-premium").checked = verified;
  document.getElementById("biz-enabled").checked = !!currentProfile.is_business;
  document.getElementById("biz-hours").value = currentProfile.work_hours || "";
  document.getElementById("biz-greeting").value = currentProfile.greeting_message || "";
  document.getElementById("biz-quick").value = currentProfile.quick_replies || "";
}
function uploadAvatar(inp) {
  const f = inp.files[0]; if (!f) return;
  const r = new FileReader(); r.onload = (ev) => {
    const img = new Image(); img.onload = async () => {
      const c = document.createElement("canvas"); c.width = 200; c.height = 200; c.getContext("2d").drawImage(img, 0, 0, 200, 200);
      const url = c.toDataURL("image/jpeg", 0.8);
      await getDb().from("profiles").update({ avatar_url: url }).eq("id", currentUser.id);
      currentProfile.avatar_url = url; syncProfileUI(); alert("Аватарка обновлена!");
    }; img.src = ev.target.result;
  }; r.readAsDataURL(f);
}
async function saveSettings() {
  const u = { display_name: document.getElementById("set-name").value.trim() || "Пользователь", username: document.getElementById("set-username").value.trim().replace(/^@/, "").toLowerCase(), bio: document.getElementById("set-bio").value.trim(), custom_status: document.getElementById("set-status").value.trim(), is_premium: document.getElementById("set-premium").checked };
  await getDb().from("profiles").update(u).eq("id", currentUser.id);
  Object.assign(currentProfile, u); syncProfileUI(); closeModal("modal-settings");
}
async function saveBusiness() {
  const u = { is_business: document.getElementById("biz-enabled").checked, work_hours: document.getElementById("biz-hours").value.trim(), greeting_message: document.getElementById("biz-greeting").value.trim(), quick_replies: document.getElementById("biz-quick").value.trim() };
  await getDb().from("profiles").update(u).eq("id", currentUser.id);
  Object.assign(currentProfile, u); closeModal("modal-business"); alert("Сохранено!");
}
function getFoldersList() {
  return [{ id: "all", name: "Все", filter: "all" }, { id: "dm", name: "Личные", filter: "dm" }, { id: "group", name: "Группы", filter: "group" }, { id: "channel", name: "Каналы", filter: "channel" }, { id: "bot", name: "Боты", filter: "bot" }, ...(Array.isArray(currentProfile?.chat_folders) ? currentProfile.chat_folders : [])];
}
function renderFolderTabs() {
  document.getElementById("folder-tabs").innerHTML = getFoldersList().map(f => `<button class="folder-tab ${activeFolder === f.id ? "active" : ""}" onclick="activeFolder='${f.id}';renderFolderTabs();renderChatList()">${f.name}</button>`).join("") + `<button class="folder-tab" onclick="openModal('modal-folders')">+ Папка</button>`;
}
function renderCustomFoldersManager() {
  const c = Array.isArray(currentProfile?.chat_folders) ? currentProfile.chat_folders : [];
  document.getElementById("custom-folders-list").innerHTML = c.length ? c.map((f, i) => `<div class="mini-card"><span>📁 ${f.name}</span><button class="btn-secondary sm" onclick="removeCustomFolder(${i})">Удалить</button></div>`).join("") : `<p class="hint">Своих папок пока нет.</p>`;
}
async function addCustomFolder() {
  const name = document.getElementById("new-folder-name").value.trim(), filter = document.getElementById("new-folder-filter").value; if (!name) return;
  const c = [...(currentProfile?.chat_folders || []), { id: "cf_" + Date.now(), name, filter }];
  await getDb().from("profiles").update({ chat_folders: c }).eq("id", currentUser.id);
  currentProfile.chat_folders = c; document.getElementById("new-folder-name").value = ""; renderCustomFoldersManager(); renderFolderTabs();
}
async function removeCustomFolder(i) {
  const c = [...(currentProfile?.chat_folders || [])]; c.splice(i, 1);
  await getDb().from("profiles").update({ chat_folders: c }).eq("id", currentUser.id);
  currentProfile.chat_folders = c; activeFolder = "all"; renderCustomFoldersManager(); renderFolderTabs(); renderChatList();
}
async function loadChats() { const { data } = await getDb().from("chats").select("*").order("created_at", { ascending: false }); allChats = data || []; renderChatList(); }
function renderChatList() {
  const q = (document.getElementById("chat-search").value || "").toLowerCase(), fObj = getFoldersList().find(f => f.id === activeFolder) || { filter: "all" };
  const list = allChats.filter(c => (fObj.filter === "all" || (c.type || "group") === fObj.filter) && (!q || (c.title || "").toLowerCase().includes(q)));
  document.getElementById("chat-list").innerHTML = list.length ? list.map(c => `<div class="chat-row" onclick="openChat('${c.id}')"><div class="avatar-circle md">${(c.title || "Ч").charAt(0).toUpperCase()}</div><div class="chat-row-mid"><div class="chat-row-top"><div class="chat-row-name">${c.title} ${c.is_verified ? '<span class="verified-badge sm">✓</span>' : ''}</div><div class="chat-row-time">${c.type || 'чат'}</div></div><div class="chat-row-preview">${c.description || 'Открыть чат'}</div></div></div>`).join("") : `<div style="padding:30px;text-align:center;color:var(--text-sec);">Пусто. Нажмите <b>✎</b> чтобы начать!</div>`;
}
async function createGroupOrChannel() {
  const type = document.getElementById("create-chat-type").value, title = document.getElementById("new-chat-title").value.trim(), description = document.getElementById("new-chat-desc").value.trim(); if (!title) return;
  const { data, error } = await getDb().from("chats").insert({ title, type, description, owner_id: currentUser.id, is_verified: !!(currentProfile.is_premium || currentProfile.is_admin) }).select().single();
  if (error) return alert(error.message); closeModal("modal-create-chat"); await loadChats(); if (data) openChat(data.id);
}
async function searchPeopleAndBots() {
  const q = (document.getElementById("dm-search-input").value || "").trim().replace(/^@/, "").toLowerCase();
  const { data: users } = await getDb().from("profiles").select("*").limit(25), { data: bots } = await getDb().from("bots").select("*").limit(25);
  let html = "";
  (users || []).filter(u => u.id !== currentUser.id && !u.is_banned && (!q || (u.username || "").includes(q) || (u.display_name || "").toLowerCase().includes(q))).forEach(u => {
    html += `<div class="mini-card"><div><strong>${u.display_name} ${u.is_premium ? '✓' : ''}</strong><div class="hint">@${u.username} • ${u.rank_name || 'Участник'}</div></div><button class="btn-primary sm" onclick="startDirectChat('${u.display_name.replace(/'/g,'')}',${!!u.is_premium})">Написать</button></div>`;
  });
  (bots || []).filter(b => !q || b.username.includes(q)).forEach(b => {
    html += `<div class="mini-card"><div><strong>🤖 ${b.name}</strong><div class="hint">@${b.username}</div></div><button class="btn-primary sm" onclick="startBotChat('${b.name.replace(/'/g,'')}','${b.username}','${(b.welcome_text||'').replace(/'/g,'')}')">Запустить</button></div>`;
  });
  document.getElementById("dm-search-results").innerHTML = html || `<p class="hint">Никого не найдено.</p>`;
}
async function startDirectChat(name, isVer) {
  closeModal("modal-new-dm"); const title = `${currentProfile.display_name} & ${name}`;
  let ex = allChats.find(c => c.type === "dm" && c.title === title);
  if (!ex) { const { data } = await getDb().from("chats").insert({ title, type: "dm", owner_id: currentUser.id, is_verified: isVer }).select().single(); ex = data; await loadChats(); }
  if (ex) openChat(ex.id);
}
async function startBotChat(name, user, welcome) {
  closeModal("modal-new-dm"); closeModal("modal-bots");
  let ex = allChats.find(c => c.type === "bot" && c.title === name);
  if (!ex) {
    const { data } = await getDb().from("chats").insert({ title: name, type: "bot", owner_id: currentUser.id, is_verified: true, description: "@" + user }).select().single();
    ex = data; await loadChats();
    if (welcome && ex) await getDb().from("messages").insert({ chat_id: ex.id, sender_id: currentUser.id, content: `🤖 [${name}]: ${welcome}` });
  }
  if (ex) openChat(ex.id);
}
async function openChat(id) {
  activeChat = allChats.find(c => c.id === id); if (!activeChat) return;
  document.getElementById("main-screen").classList.add("hidden"); document.getElementById("chat-screen").classList.remove("hidden");
  document.getElementById("active-chat-title").textContent = activeChat.title;
  document.getElementById("active-chat-verified").classList.toggle("hidden", !activeChat.is_verified);
  document.getElementById("active-chat-sub").textContent = activeChat.description || "в сети";
  const qrBtn = document.getElementById("btn-quick-replies"), qrBar = document.getElementById("quick-replies-bar");
  if (currentProfile?.is_business && currentProfile?.quick_replies) { qrBtn.classList.remove("hidden"); qrBar.innerHTML = currentProfile.quick_replies.split(";").map(s => s.trim()).filter(Boolean).map(t => `<button type="button" class="qr-chip" onclick="sendQuickText('${t.replace(/'/g,'')}')">${t}</button>`).join(""); }
  else { qrBtn.classList.add("hidden"); qrBar.classList.add("hidden"); }
  await loadMessages();
}
function closeChat() { activeChat = null; document.getElementById("chat-screen").classList.add("hidden"); document.getElementById("main-screen").classList.remove("hidden"); }
function toggleQuickRepliesBar() { document.getElementById("quick-replies-bar").classList.toggle("hidden"); }
async function loadMessages() {
  if (!activeChat) return;
  const { data } = await getDb().from("messages").select("*").eq("chat_id", activeChat.id).order("created_at", { ascending: true });
  const box = document.getElementById("messages-box");
  box.innerHTML = (data || []).map(m => `<div class="msg-bubble ${m.sender_id === currentUser.id ? 'out' : 'in'}">${m.media_url ? `<img src="${m.media_url}" class="msg-photo">` : ''}<div>${m.content || ''}</div><div class="msg-time">${new Date(m.created_at).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}</div></div>`).join("");
  box.scrollTop = box.scrollHeight;
}
document.getElementById("msg-form").onsubmit = async (e) => {
  e.preventDefault(); const inp = document.getElementById("msg-input"), text = inp.value.trim(); if (!text || !activeChat) return; inp.value = "";
  if (text.startsWith("/") && currentPerms.can_admin_panel && activeChat.type !== "bot") {
    const res = await processAdminCommand(text);
    await getDb().from("messages").insert({ chat_id: activeChat.id, sender_id: currentUser.id, content: `🛡️ [Система]: ${res}` });
    return await loadMessages();
  }
  await getDb().from("messages").insert({ chat_id: activeChat.id, sender_id: currentUser.id, content: text });
  if (activeChat.type === "bot") await getDb().from("messages").insert({ chat_id: activeChat.id, sender_id: currentUser.id, content: `🤖 [${activeChat.title}]: Команда «${text}» выполнена.` });
  await loadMessages();
};
async function sendQuickText(t) { await getDb().from("messages").insert({ chat_id: activeChat.id, sender_id: currentUser.id, content: t }); await loadMessages(); }
function sendPhotoMessage(inp) { const f = inp.files[0]; if (!f || !activeChat) return; const r = new FileReader(); r.onload = async (ev) => { await getDb().from("messages").insert({ chat_id: activeChat.id, sender_id: currentUser.id, media_url: ev.target.result, content: "" }); await loadMessages(); }; r.readAsDataURL(f); }
async function loadMyBots() { const { data } = await getDb().from("bots").select("*").eq("owner_id", currentUser.id); document.getElementById("my-bots-list").innerHTML = (data || []).map(b => `<div class="mini-card"><div><strong>🤖 ${b.name}</strong> (@${b.username})<div class="hint">${b.token}</div></div><button class="btn-primary sm" onclick="startBotChat('${b.name}','${b.username}','${b.welcome_text}')">Чат</button></div>`).join("") || `<p class="hint">Нет ботов.</p>`; }
async function createBot() { const name = document.getElementById("bot-name").value.trim(), welcome_text = document.getElementById("bot-welcome").value.trim() || "Привет!"; let username = document.getElementById("bot-username").value.trim().replace(/^@/, "").toLowerCase(); if (!name || !username) return; if (!username.endsWith("_bot")) username += "_bot"; const token = Math.floor(100000 + Math.random() * 900000) + ":PRIME_" + Math.random().toString(36).slice(2, 10).toUpperCase(); await getDb().from("bots").insert({ owner_id: currentUser.id, name, username, token, welcome_text }); await loadMyBots(); }
function getTargetFilter(raw) { const val = raw.trim().replace(/^@/, ""); return /^[0-9a-f-]{36}$/i.test(val) ? { col: "id", val } : { col: "username", val: val.toLowerCase() }; }
async function processAdminCommand(rawCmd) {
  const parts = rawCmd.trim().split(/\s+/), cmd = parts[0].toLowerCase(), target = parts[1], arg = parts.slice(2).join(" ");
  if (cmd === "/help") {
    let list = "Доступные команды:\n/help — список команд\n";
    if (currentPerms.can_ban) list += "/ban @user — бан\n/unban @user — разбан\n";
    if (currentPerms.can_give_premium) list += "/premium @user — Prime Premium + ✓\n/unpremium @user — снять Premium\n";
    if (currentPerms.can_manage_ranks) list += "/rank @user Ранг — выдать ранг\n";
    return list;
  }
  if (!target) return "Укажите @username или ID.";
  const f = getTargetFilter(target);
  if (cmd === "/ban") { if (!currentPerms.can_ban) return "⛔ Нет прав."; await getDb().from("profiles").update({ is_banned: true }).eq(f.col, f.val); return `🚫 ${target} забанен.`; }
  if (cmd === "/unban") { if (!currentPerms.can_ban) return "⛔ Нет прав."; await getDb().from("profiles").update({ is_banned: false }).eq(f.col, f.val); return `✅ ${target} разбанен.`; }
  if (cmd === "/premium") { if (!currentPerms.can_give_premium) return "⛔ Нет прав."; await getDb().from("profiles").update({ is_premium: true }).eq(f.col, f.val); return `✓ ${target} выдан Prime Premium.`; }
  if (cmd === "/unpremium") { if (!currentPerms.can_give_premium) return "⛔ Нет прав."; await getDb().from("profiles").update({ is_premium: false }).eq(f.col, f.val); return `✕ С ${target} снят Premium.`; }
  if (cmd === "/rank") {
    if (!currentPerms.can_manage_ranks) return "⛔ Нет прав.";
    const rObj = allRanks.find(r => r.name.toLowerCase() === arg.toLowerCase());
    if (!rObj) return `Ранг не найден. Есть: ${allRanks.map(r => r.name).join(", ")}`;
    await getDb().from("profiles").update({ rank_name: rObj.name, is_admin: rObj.can_admin_panel }).eq(f.col, f.val);
    return `🎖️ ${target} назначен ранг «${rObj.name}».`;
  }
  return "Неизвестная команда. Введите /help";
}
async function runAdminCommand() { const inp = document.getElementById("admin-cmd-input"); if (!inp.value.trim()) return; document.getElementById("admin-cmd-log").textContent = await processAdminCommand(inp.value); inp.value = ""; loadAdminPanel(); }
async function execAdminAction(type, val) { const target = document.getElementById("admin-target-input").value.trim(); if (!target) return alert("Введите @username или ID!"); const cmd = type === "ban" ? (val ? `/ban ${target}` : `/unban ${target}`) : type === "premium" ? (val ? `/premium ${target}` : `/unpremium ${target}`) : `/rank ${target} ${document.getElementById("admin-assign-rank-select").value}`; document.getElementById("admin-cmd-log").textContent = await processAdminCommand(cmd); loadAdminPanel(); }
async function createNewRank() { if (!currentPerms.can_manage_ranks) return; const name = document.getElementById("new-rank-name").value.trim(); if (!name) return; await getDb().from("ranks").upsert({ name, can_admin_panel: document.getElementById("nr-panel").checked, can_ban: document.getElementById("nr-ban").checked, can_give_premium: document.getElementById("nr-prem").checked, can_manage_ranks: document.getElementById("nr-ranks").checked }); document.getElementById("new-rank-name").value = ""; alert(`Ранг «${name}» создан!`); loadAdminPanel(); }
async function loadAdminPanel() {
  document.getElementById("admin-my-perms").textContent = `Ранг: ${currentProfile.rank_name || 'Создатель'} | Права: ${currentPerms.can_ban ? 'Бан ' : ''}${currentPerms.can_give_premium ? 'Premium ' : ''}${currentPerms.can_manage_ranks ? 'Ранги' : ''}`;
  document.getElementById("admin-create-rank-box").classList.toggle("hidden", !currentPerms.can_manage_ranks);
  const { data: ranks } = await getDb().from("ranks").select("*"); allRanks = ranks || [];
  document.getElementById("admin-assign-rank-select").innerHTML = allRanks.map(r => `<option value="${r.name}">${r.name}</option>`).join("");
  const { data: users } = await getDb().from("profiles").select("*").limit(30);
  document.getElementById("admin-users-list").innerHTML = (users || []).map(u => `<div class="mini-card" onclick="document.getElementById('admin-target-input').value='${u.username}'"><div><strong>${u.display_name} ${u.is_premium ? '✓' : ''} ${u.is_banned ? '🚫' : ''}</strong><div class="hint">@${u.username} • [${u.rank_name || 'Участник'}]</div></div><span class="hint">Выбрать</span></div>`).join("");
}
window.logoutUser = async () => { await getDb().auth.signOut(); location.reload(); };
