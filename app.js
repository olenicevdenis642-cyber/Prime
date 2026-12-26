const P_ID = "qaabvryphkqksslyswhl";
const P_DOM = "supabase.co";
const SUPABASE_URL = "https://" + P_ID + "." + P_DOM;
const SUPABASE_KEY = "sb_publishable_G6K6a0JBPJ_wimPEnbk26A_Ro_ACkB0";

let db = null;
let currentUser = null;
let currentProfile = null;
let activeChatId = null;
let replyToMsg = null;
let isRegisterMode = false;
let mediaRecorder = null;
let recordedChunks = [];
let recordInterval = null;
let activeStream = null;

function getDb() {
  if (db) return db;
  if (!window.supabase) throw new Error("Не загружен файл supabase.min.js");
  db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
  return db;
}

// Смена темы
document.getElementById("btn-theme").onclick = () => {
  const isLight = document.body.classList.toggle("light-theme");
  document.getElementById("btn-theme").textContent = isLight ? "🌙" : "☀️";
  localStorage.setItem("prime_theme", isLight ? "light" : "dark");
};
if (localStorage.getItem("prime_theme") === "light") {
  document.body.classList.add("light-theme");
  document.getElementById("btn-theme").textContent = "🌙";
}

// Переключение Вход / Регистрация
document.getElementById("toggle-auth-mode").onclick = (e) => {
  e.preventDefault();
  isRegisterMode = !isRegisterMode;
  document.getElementById("register-fields").classList.toggle("hidden", !isRegisterMode);
  document.getElementById("auth-submit-btn").textContent = isRegisterMode ? "Создать аккаунт Prime" : "Войти";
  document.getElementById("toggle-auth-mode").textContent = isRegisterMode ? "Уже есть аккаунт? Войти" : "Нет аккаунта? Зарегистрироваться";
};

// Отправка формы Входа / Регистрации
document.getElementById("auth-form").onsubmit = async (e) => {
  e.preventDefault();
  const email = document.getElementById("auth-email").value.trim();
  const password = document.getElementById("auth-pass").value;
  const errEl = document.getElementById("auth-error");
  errEl.textContent = "Подключаемся к Prime...";

  try {
    const client = getDb();
    if (isRegisterMode) {
      const displayName = document.getElementById("auth-name").value.trim() || "Пользователь Prime";
      let username = document.getElementById("auth-username").value.trim().replace(/^@/, "").toLowerCase();
      if (!username) username = "user_" + Math.floor(1000 + Math.random() * 9000);

      const { count } = await client.from("profiles").select("*", { count: "exact", head: true });
      const isFirstUser = (count === 0);

      const { data, error } = await client.auth.signUp({ email, password });
      if (error) { errEl.textContent = error.message; return; }
      if (data.user) {
        const { error: profErr } = await client.from("profiles").insert({
          id: data.user.id, email, display_name: displayName, username,
          is_admin: isFirstUser, is_premium: isFirstUser
        });
        if (profErr) { errEl.textContent = "Ошибка профиля: " + profErr.message; return; }
        errEl.textContent = "";
        await initSession(data.user);
      }
    } else {
      const { data, error } = await client.auth.signInWithPassword({ email, password });
      if (error) { errEl.textContent = "Ошибка входа: " + error.message; return; }
      errEl.textContent = "";
      await initSession(data.user);
    }
  } catch (err) {
    errEl.textContent = "Ошибка: " + err.message;
  }
};

async function initSession(user) {
  const client = getDb();
  currentUser = user;
  const { data } = await client.from("profiles").select("*").eq("id", user.id).single();
  currentProfile = data;

  if (currentProfile?.is_banned) {
    document.querySelectorAll(".screen").forEach(s => s.classList.remove("active"));
    document.getElementById("screen-banned").classList.add("active");
    document.getElementById("ban-reason-display").textContent = "Причина: " + (currentProfile.ban_reason || "нарушение правил Prime");
    return;
  }

  applyProfileUI();
  document.getElementById("screen-auth").classList.remove("active");
  document.getElementById("screen-main").classList.add("active");
  loadMyChats();
  loadWall();
  loadShowcase();
  subscribeRealtime();
}

window.logoutUser = async () => {
  try { await getDb().auth.signOut(); } catch (e) {}
  location.reload();
};

function applyProfileUI() {
  if (!currentProfile) return;
  document.body.classList.toggle("premium-theme", currentProfile.is_premium);
  document.getElementById("header-badge").classList.toggle("hidden", !currentProfile.is_premium);
  document.getElementById("btn-open-admin").classList.toggle("hidden", !currentProfile.is_admin);
  document.getElementById("prof-username").textContent = "@" + currentProfile.username + (currentProfile.is_admin ? " (Администратор)" : "");
  document.getElementById("prof-name").value = currentProfile.display_name || "";
  document.getElementById("prof-bio").value = currentProfile.bio || "";
  document.getElementById("prof-is-biz").checked = !!currentProfile.is_business;
  document.getElementById("prof-hours").value = currentProfile.work_hours || "";
  document.getElementById("prof-greeting").value = currentProfile.greeting_message || "";
}

document.querySelectorAll(".tab-btn").forEach(btn => {
  btn.onclick = () => {
    document.querySelectorAll(".tab-btn").forEach(b => b.classList.remove("active"));
    document.querySelectorAll(".tab-content").forEach(c => c.classList.remove("active"));
    btn.classList.add("active");
    document.getElementById("tab-" + btn.dataset.tab).classList.add("active");
  };
});

const searchInput = document.getElementById("user-search-input");
const searchResults = document.getElementById("search-results");
const chatList = document.getElementById("chat-list");

searchInput.oninput = async () => {
  const client = getDb();
  const q = searchInput.value.trim().replace(/^@/, "");
  if (!q) { searchResults.classList.add("hidden"); chatList.classList.remove("hidden"); return; }
  const { data: users } = await client.from("profiles").select("*").or(`username.ilike.%${q}%,display_name.ilike.%${q}%`).neq("id", currentUser.id).limit(10);
  const { data: pubChats } = await client.from("chats").select("*").ilike("title", `%${q}%`).neq("chat_type", "direct").limit(10);

  searchResults.innerHTML = "";
  searchResults.classList.remove("hidden");
  chatList.classList.add("hidden");

  (users || []).forEach(u => {
    const div = document.createElement("div");
    div.className = "chat-item";
    div.innerHTML = `<div class="avatar">${u.display_name[0].toUpperCase()}</div><div class="chat-info"><div class="chat-name">${u.display_name} ${u.is_premium ? "★" : ""}</div><div class="chat-sub">@${u.username}</div></div>`;
    div.onclick = () => startDirectChat(u);
    searchResults.appendChild(div);
  });

  (pubChats || []).forEach(c => {
    const div = document.createElement("div");
    div.className = "chat-item";
    div.innerHTML = `<div class="avatar" style="background:#8b5cf6">#</div><div class="chat-info"><div class="chat-name">${c.title}</div><div class="chat-sub">${c.chat_type === "channel" ? "Канал Prime" : "Группа Prime"}</div></div>`;
    div.onclick = async () => {
      await client.from("chat_members").upsert({ chat_id: c.id, user_id: currentUser.id, role: "member" });
      searchInput.value = "";
      searchResults.classList.add("hidden");
      chatList.classList.remove("hidden");
      openDialog(c.id, c.title, c.chat_type === "channel" ? "Канал" : "Группа", c.chat_type, c.owner_id);
      loadMyChats();
    };
    searchResults.appendChild(div);
  });
};

document.getElementById("btn-new-group").onclick = () => document.getElementById("modal-group").classList.remove("hidden");
document.getElementById("btn-create-group").onclick = async () => {
  const client = getDb();
  const chat_type = document.getElementById("group-type").value;
  const title = document.getElementById("group-title").value.trim();
  const description = document.getElementById("group-desc").value.trim();
  if (!title) return;
  const { data: chat, error } = await client.from("chats").insert({ chat_type, title, description, owner_id: currentUser.id }).select().single();
  if (error) { alert(error.message); return; }
  await client.from("chat_members").insert({ chat_id: chat.id, user_id: currentUser.id, role: "owner" });
  closeModal("modal-group");
  loadMyChats();
  openDialog(chat.id, chat.title, chat_type === "channel" ? "Канал" : "Группа", chat_type, currentUser.id);
};

async function startDirectChat(otherUser, initialText = "") {
  const client = getDb();
  const { data: chatId, error } = await client.rpc("get_or_create_direct_chat", { user_a: currentUser.id, user_b: otherUser.id });
  if (error) { alert(error.message); return; }
  searchInput.value = "";
  searchResults.classList.add("hidden");
  chatList.classList.remove("hidden");
  await openDialog(chatId, otherUser.display_name + (otherUser.is_premium ? " ★" : ""), "@" + otherUser.username, "direct", null);
  if (initialText) await client.from("messages").insert({ chat_id: chatId, sender_id: currentUser.id, content: initialText });
  loadMyChats();
}

async function loadMyChats() {
  const client = getDb();
  const { data: memberships } = await client.from("chat_members").select("chat_id, chats(*)").eq("user_id", currentUser.id);
  if (!memberships || !memberships.length) {
    chatList.innerHTML = `<p class="muted" style="padding:1.5rem;text-align:center;">Пока нет диалогов. Введите @username в поиске или нажмите «+ Чат»!</p>`;
    return;
  }
  chatList.innerHTML = "";
  for (const m of memberships) {
    const c = m.chats;
    if (!c) continue;
    if (c.chat_type === "direct") {
      const { data: other } = await client.from("chat_members").select("profiles(*)").eq("chat_id", c.id).neq("user_id", currentUser.id).single();
      const u = other?.profiles;
      if (!u) continue;
      const div = document.createElement("div");
      div.className = "chat-item";
      div.innerHTML = `<div class="avatar">${u.display_name[0].toUpperCase()}</div><div class="chat-info"><div class="chat-name">${u.display_name} ${u.is_premium ? "★" : ""}</div><div class="chat-sub">@${u.username}</div></div>`;
      div.onclick = () => openDialog(c.id, u.display_name + (u.is_premium ? " ★" : ""), "@" + u.username, "direct", null);
      chatList.appendChild(div);
    } else {
      const div = document.createElement("div");
      div.className = "chat-item";
      div.innerHTML = `<div class="avatar" style="background:#8b5cf6">${c.title[0].toUpperCase()}</div><div class="chat-info"><div class="chat-name">${c.title}</div><div class="chat-sub">${c.chat_type === "channel" ? "Канал Prime" : "Группа Prime"}</div></div>`;
      div.onclick = () => openDialog(c.id, c.title, c.chat_type === "channel" ? "Канал" : "Группа", c.chat_type, c.owner_id);
      chatList.appendChild(div);
    }
  }
}

async function openDialog(chatId, title, sub, type = "direct", ownerId = null) {
  activeChatId = chatId;
  cancelReply();
  document.getElementById("dialog-name").textContent = title;
  document.getElementById("dialog-status").textContent = sub;
  document.getElementById("dialog-avatar").textContent = title[0].toUpperCase();
  const canWrite = (type !== "channel" || ownerId === currentUser.id || currentProfile?.is_admin);
  document.getElementById("message-form").classList.toggle("hidden", !canWrite);
  document.getElementById("screen-main").classList.remove("active");
  document.getElementById("screen-dialog").classList.add("active");
  await loadMessages();
}

document.getElementById("btn-back-chats").onclick = () => {
  activeChatId = null;
  document.getElementById("screen-dialog").classList.remove("active");
  document.getElementById("screen-main").classList.add("active");
  loadMyChats();
};

async function loadMessages() {
  if (!activeChatId) return;
  const { data } = await getDb().from("messages").select("*").eq("chat_id", activeChatId).order("created_at", { ascending: true });
  const area = document.getElementById("messages-area");
  area.innerHTML = "";
  (data || []).forEach(m => appendMessageUI(m));
  area.scrollTop = area.scrollHeight;
}

function appendMessageUI(m) {
  const area = document.getElementById("messages-area");
  const isOut = m.sender_id === currentUser.id;
  const div = document.createElement("div");
  div.className = `msg ${isOut ? "out" : "in"}`;
  const time = new Date(m.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  let mediaHtml = "";
  if (m.media_url) {
    if (m.media_type === "voice") mediaHtml = `<audio controls src="${m.media_url}"></audio>`;
    else if (m.media_type === "sphere") mediaHtml = `<video class="sphere-video" src="${m.media_url}" controls playsinline loop></video>`;
    else mediaHtml = `<img src="${m.media_url}" alt="media">`;
  }
  div.innerHTML = `${mediaHtml}${m.content || ""}<span class="msg-time">${time}</span>`;
  div.onclick = () => {
    replyToMsg = m;
    document.getElementById("reply-text-preview").textContent = "Ответ на: " + (m.content || "[Медиа]");
    document.getElementById("reply-bar").classList.remove("hidden");
  };
  area.appendChild(div);
  area.scrollTop = area.scrollHeight;
}

window.cancelReply = () => { replyToMsg = null; document.getElementById("reply-bar").classList.add("hidden"); };

async function uploadBlob(blob, ext) {
  const client = getDb();
  const path = `${currentUser.id}/${Date.now()}.${ext}`;
  const { error } = await client.storage.from("prime-media").upload(path, blob);
  if (error) { alert("Ошибка загрузки: " + error.message); return ""; }
  const { data } = client.storage.from("prime-media").getPublicUrl(path);
  return data.publicUrl;
}

document.getElementById("message-form").onsubmit = async (e) => {
  e.preventDefault();
  const input = document.getElementById("message-input");
  const fileInput = document.getElementById("chat-file");
  const content = input.value.trim();
  const file = fileInput.files[0];
  if ((!content && !file) || !activeChatId) return;
  input.value = "";
  let mediaUrl = "";
  if (file) { mediaUrl = await uploadBlob(file, file.name.split(".").pop() || "jpg"); fileInput.value = ""; }
  await getDb().from("messages").insert({
    chat_id: activeChatId, sender_id: currentUser.id, content,
    media_url: mediaUrl, media_type: mediaUrl ? "image" : "text",
    reply_to_id: replyToMsg ? replyToMsg.id : null
  });
  cancelReply();
};

document.getElementById("btn-rec-voice").onclick = async () => {
  try {
    activeStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    recordedChunks = [];
    mediaRecorder = new MediaRecorder(activeStream);
    mediaRecorder.ondataavailable = e => { if (e.data.size > 0) recordedChunks.push(e.data); };
    mediaRecorder.onstop = async () => {
      activeStream.getTracks().forEach(t => t.stop());
      if (!recordedChunks.length) return;
      const blob = new Blob(recordedChunks, { type: "audio/webm" });
      const url = await uploadBlob(blob, "webm");
      if (url && activeChatId) await getDb().from("messages").insert({ chat_id: activeChatId, sender_id: currentUser.id, media_url: url, media_type: "voice" });
    };
    mediaRecorder.start();
    document.getElementById("record-bar").classList.remove("hidden");
    let sec = 0;
    recordInterval = setInterval(() => {
      sec++;
      document.getElementById("record-timer").textContent = `Запись 00:${sec.toString().padStart(2, "0")}`;
    }, 1000);
  } catch (err) { alert("Нет доступа к микрофону: " + err.message); }
};

document.getElementById("btn-stop-record").onclick = () => { clearInterval(recordInterval); document.getElementById("record-bar").classList.add("hidden"); if (mediaRecorder && mediaRecorder.state !== "inactive") mediaRecorder.stop(); };
document.getElementById("btn-cancel-record").onclick = () => { clearInterval(recordInterval); recordedChunks = []; document.getElementById("record-bar").classList.add("hidden"); if (mediaRecorder && mediaRecorder.state !== "inactive") mediaRecorder.stop(); };

document.getElementById("btn-rec-sphere").onclick = async () => {
  try {
    activeStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: true });
    document.getElementById("sphere-preview").srcObject = activeStream;
    document.getElementById("modal-sphere").classList.remove("hidden");
    recordedChunks = [];
    mediaRecorder = new MediaRecorder(activeStream);
    mediaRecorder.ondataavailable = e => { if (e.data.size > 0) recordedChunks.push(e.data); };
    mediaRecorder.onstop = async () => {
      activeStream.getTracks().forEach(t => t.stop());
      closeModal("modal-sphere");
      if (!recordedChunks.length) return;
      const blob = new Blob(recordedChunks, { type: "video/webm" });
      const url = await uploadBlob(blob, "webm");
      if (url && activeChatId) await getDb().from("messages").insert({ chat_id: activeChatId, sender_id: currentUser.id, media_url: url, media_type: "sphere" });
    };
    mediaRecorder.start();
  } catch (err) { alert("Нет доступа к камере: " + err.message); }
};

document.getElementById("btn-finish-sphere").onclick = () => { if (mediaRecorder && mediaRecorder.state !== "inactive") mediaRecorder.stop(); };
document.getElementById("btn-abort-sphere").onclick = () => { recordedChunks = []; if (mediaRecorder && mediaRecorder.state !== "inactive") mediaRecorder.stop(); };

document.getElementById("wall-form").onsubmit = async (e) => {
  e.preventDefault();
  const input = document.getElementById("wall-input");
  const fileInput = document.getElementById("wall-file");
  const content = input.value.trim();
  const file = fileInput.files[0];
  if (!content && !file) return;
  let mediaUrl = "";
  if (file) { mediaUrl = await uploadBlob(file, file.name.split(".").pop() || "jpg"); fileInput.value = ""; }
  input.value = "";
  await getDb().from("wall_posts").insert({ author_id: currentUser.id, content, media_url: mediaUrl });
  loadWall();
};

async function loadWall() {
  const { data } = await getDb().from("wall_posts").select("*, profiles(display_name, username, is_premium)").order("created_at", { ascending: false }).limit(30);
  const feed = document.getElementById("wall-feed");
  feed.innerHTML = "";
  (data || []).forEach(p => {
    const likes = Array.isArray(p.likes) ? p.likes : [];
    const canDelete = currentProfile?.is_admin || p.author_id === currentUser.id;
    const card = document.createElement("div");
    card.className = "post-card";
    card.innerHTML = `<div class="post-header"><div class="post-author">${p.profiles?.display_name || "Prime"} ${p.profiles?.is_premium ? "★" : ""} <span class="muted">@${p.profiles?.username || ""}</span></div>${canDelete ? `<button class="icon-btn" onclick="deletePost('${p.id}')">🗑️</button>` : ""}</div><div>${p.content || ""}</div>${p.media_url ? `<img class="post-img" src="${p.media_url}">` : ""}<div class="post-footer"><span>${new Date(p.created_at).toLocaleString([], { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</span><button class="like-btn" onclick="toggleLike('${p.id}')">❤ ${likes.length}</button></div>`;
    feed.appendChild(card);
  });
}

window.deletePost = async (postId) => { await getDb().from("wall_posts").delete().eq("id", postId); loadWall(); };
window.toggleLike = async (postId) => {
  const client = getDb();
  const { data } = await client.from("wall_posts").select("likes").eq("id", postId).single();
  let likes = Array.isArray(data?.likes) ? data.likes : [];
  if (likes.includes(currentUser.id)) likes = likes.filter(id => id !== currentUser.id);
  else likes.push(currentUser.id);
  await client.from("wall_posts").update({ likes }).eq("id", postId);
  loadWall();
};

document.getElementById("btn-add-item").onclick = () => document.getElementById("modal-item").classList.remove("hidden");
document.getElementById("btn-save-item").onclick = async () => {
  const title = document.getElementById("item-title").value.trim();
  const description = document.getElementById("item-desc").value.trim();
  const price = parseFloat(document.getElementById("item-price").value) || 0;
  const file = document.getElementById("item-file").files[0];
  if (!title) return;
  let imageUrl = "";
  if (file) imageUrl = await uploadBlob(file, file.name.split(".").pop() || "jpg");
  await getDb().from("showcase_items").insert({ owner_id: currentUser.id, title, description, price, image_url: imageUrl });
  closeModal("modal-item");
  loadShowcase();
};

async function loadShowcase() {
  const { data } = await getDb().from("showcase_items").select("*, profiles(*)").order("created_at", { ascending: false });
  const grid = document.getElementById("showcase-list");
  grid.innerHTML = "";
  (data || []).forEach(it => {
    const card = document.createElement("div");
    card.className = "item-card";
    card.innerHTML = `${it.image_url ? `<img src="${it.image_url}">` : ""}<div class="item-body"><div><strong>${it.title}</strong><div class="chat-sub">${it.description || ""}</div></div><div><div class="item-price">${it.price} ₽</div>${it.owner_id !== currentUser.id ? `<button class="btn-small" style="width:100%" onclick='orderItem(${JSON.stringify(it.profiles)}, "${it.title}", ${it.price})'>Заказать</button>` : ""}</div></div>`;
    grid.appendChild(card);
  });
}

window.orderItem = (seller, title, price) => { if (seller) startDirectChat(seller, `Здравствуйте! Хочу заказать из Витрины Prime: «${title}» (${price} ₽)`); };

document.getElementById("btn-my-profile").onclick = () => document.getElementById("modal-profile").classList.remove("hidden");
document.getElementById("btn-open-premium").onclick = () => document.getElementById("modal-premium").classList.remove("hidden");
document.getElementById("btn-open-admin").onclick = () => document.getElementById("modal-admin").classList.remove("hidden");
window.closeModal = (id) => document.getElementById(id).classList.add("hidden");

document.getElementById("btn-save-profile").onclick = async () => {
  const updates = {
    display_name: document.getElementById("prof-name").value.trim(),
    bio: document.getElementById("prof-bio").value.trim(),
    is_business: document.getElementById("prof-is-biz").checked,
    work_hours: document.getElementById("prof-hours").value.trim(),
    greeting_message: document.getElementById("prof-greeting").value.trim()
  };
  await getDb().from("profiles").update(updates).eq("id", currentUser.id);
  currentProfile = { ...currentProfile, ...updates };
  applyProfileUI();
  closeModal("modal-profile");
};

document.getElementById("btn-toggle-premium").onclick = async () => {
  const nextVal = !currentProfile.is_premium;
  await getDb().from("profiles").update({ is_premium: nextVal }).eq("id", currentUser.id);
  currentProfile.is_premium = nextVal;
  applyProfileUI();
  closeModal("modal-premium");
};

window.adminAction = async (action) => {
  const target = document.getElementById("admin-target-user").value.trim().replace(/^@/, "").toLowerCase();
  const reason = document.getElementById("admin-ban-reason").value.trim();
  const statusEl = document.getElementById("admin-status-msg");
  if (!target) { statusEl.textContent = "Укажите @username!"; return; }

  let updates = {};
  if (action === "ban") updates = { is_banned: true, ban_reason: reason || "Нарушение правил Prime" };
  if (action === "unban") updates = { is_banned: false, ban_reason: "" };
  if (action === "give_prem") updates = { is_premium: true };
  if (action === "rem_prem") updates = { is_premium: false };

  const { data, error } = await getDb().from("profiles").update(updates).eq("username", target).select();
  if (error || !data.length) statusEl.textContent = "Пользователь @" + target + " не найден.";
  else statusEl.textContent = `Успешно применено к @${target}!`;
};

function subscribeRealtime() {
  getDb().channel("prime-live")
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, payload => {
      if (payload.new.chat_id === activeChatId) appendMessageUI(payload.new);
    })
    .on("postgres_changes", { event: "UPDATE", schema: "public", table: "profiles", filter: `id=eq.${currentUser.id}` }, payload => {
      if (payload.new.is_banned) location.reload();
    })
    .subscribe();
}

(async () => {
  const st = document.getElementById("db-status-badge");
  try {
    const client = getDb();
    const { error } = await client.from("profiles").select("id").limit(1);
    if (st) {
      st.textContent = error ? "⚠️ База: " + error.message : "✅ База данных Prime подключена!";
      st.style.color = error ? "#ef4444" : "#22c55e";
    }
    const { data } = await client.auth.getSession();
    if (data.session?.user) await initSession(data.session.user);
  } catch (e) {
    if (st) { st.textContent = "❌ " + e.message; st.style.color = "#ef4444"; }
  }
})();
