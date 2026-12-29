// ========== عناصر صفحه ==========
const app = document.getElementById('app');
const searchInput = document.getElementById('search');
const userList = document.getElementById('users');
const chatTitle = document.getElementById('chat-title');
const chatAvatar = document.getElementById('chat-avatar');
const messagesBox = document.getElementById('messages');
const sendForm = document.getElementById('send-form');
const textInput = document.getElementById('text');
const fileInput = document.getElementById('file');
const csrfToken = sendForm.querySelector('[name=csrfmiddlewaretoken]').value;

const COLORS = ['#e17076', '#7bc862', '#65aadd', '#a695e7', '#ee7aae', '#6ec9cb', '#faa774'];
const TRASH_ICON = '<svg viewBox="0 0 24 24"><path d="M9 3h6l1 2h4v2H4V5h4zM6 9h12l-1 12H7z"/></svg>';

const EDIT_ICON = '<svg viewBox="0 0 24 24"><path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75z"/></svg>';

let currentUser = null;  // کسی که الان با او چت می‌کنیم
let socket;

// ========== آواتار رنگی ==========
// رنگ از روی نام ساخته می‌شود، پس رنگ هر کاربر همیشه ثابت است
function setAvatar(element, username) {
    let sum = 0;
    for (const letter of username) sum += letter.charCodeAt(0);
    element.textContent = username[0];
    element.style.background = COLORS[sum % COLORS.length];
}

// ========== لیست کاربران ==========
async function loadUsers() {
    const response = await fetch(`/users/?q=${encodeURIComponent(searchInput.value)}`);
    const data = await response.json();

    userList.innerHTML = '';
    for (const user of data.users) {
        const username = user.username;
        const li = document.createElement('li');
        li.innerHTML = '<span class="avatar"></span><span></span>';
        setAvatar(li.children[0], username);
        li.children[1].textContent = username;
        if (username === currentUser) li.classList.add('active');
        if (user.online) li.classList.add('online');  // نقطه سبز
        li.onclick = () => openChat(username);
        userList.appendChild(li);
    }
}

async function openChat(username) {
    if (username !== currentUser) clearPreview();
    currentUser = username;
    chatTitle.textContent = username;
    chatStatus.textContent = '';
    setAvatar(chatAvatar, username);
    chatAvatar.hidden = false;
    sendForm.hidden = false;
    menuButton.hidden = false;
    app.classList.add('chat-open');  // برای موبایل
    loadUsers();

    const response = await fetch(`/messages/${encodeURIComponent(username)}/`);
    const data = await response.json();

    messagesBox.innerHTML = '';
    data.messages.forEach(addMessage);
    showStatus(data.online);
}

// ========== وضعیت آنلاین ==========
const chatStatus = document.getElementById('chat-status');

function showStatus(online) {
    chatStatus.textContent = online ? 'آنلاین' : 'آفلاین';
}

// ========== نمایش پیام ==========
function addMessage(message) {
    const isMine = message.sender !== currentUser;

    const div = document.createElement('div');
    div.className = isMine ? 'message mine' : 'message';
    div.dataset.id = message.id;
    div.innerHTML = '<div class="body"></div><time></time>';
    const body = div.querySelector('.body');

    if (message.type === 'text') {
        body.textContent = message.text;
    } else {
        const link = document.createElement('a');
        link.target = '_blank';
        body.appendChild(link);

        if (message.type === 'image') {
            link.href = message.file_url;
            const img = document.createElement('img');
            img.src = message.file_url;
            img.onload = scrollToBottom;
            link.appendChild(img);
        } else if (message.type === 'file') {
            link.href = message.file_url;
            link.textContent = 'دانلود فایل: ' + decodeURIComponent(message.file_url.split('/').pop());
        } else {
            const lat = message.latitude;
            const lng = message.longitude;
            link.href = `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=16/${lat}/${lng}`;
            link.textContent = 'مشاهده موقعیت روی نقشه';
        }
    }

    div.querySelector('time').textContent = new Date(message.created_at)
        .toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' });

    if (isMine) {
        const actions = document.createElement('div');
        actions.className = 'actions';

        // مداد فقط برای پیام متنی، و بالای سطل زباله
        if (message.type === 'text') {
            actions.appendChild(createButton(EDIT_ICON, 'ویرایش پیام', () => editMessage(message.id)));
        }
        actions.appendChild(createButton(TRASH_ICON, 'حذف پیام', () => deleteMessage(message.id)));
        div.appendChild(actions);
    }

    messagesBox.appendChild(div);
    scrollToBottom();
}

function createButton(icon, title, action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.title = title;
    button.innerHTML = icon;
    button.onclick = action;
    return button;
}

function scrollToBottom() {
    messagesBox.scrollTop = messagesBox.scrollHeight;
}

// ========== وب‌سوکت ==========
function connectSocket() {
    const protocol = location.protocol === 'https:' ? 'wss' : 'ws';
    socket = new WebSocket(`${protocol}://${location.host}/ws/chat/`);

    // دریافت از سرور
    socket.onmessage = function (event) {
        const message = JSON.parse(event.data);
        // وضعیت کاربرِ گفت‌وگوی باز تغییر کرده
        if (message.presence && message.presence === currentUser) {
            showStatus(message.online);
        }
        if (message.cleared) {
            // اگر همین گفت‌وگو باز است، صفحه را خالی کن
            if (message.cleared.includes(currentUser) && message.cleared.includes(myAvatar.dataset.name)) {
                messagesBox.innerHTML = '';
            }
        } else if (message.deleted) {
            document.querySelector(`[data-id="${message.deleted}"]`)?.remove();
        } else if (message.edited) {
            // پیام ویرایش شده: فقط متن همان حباب را عوض کن
            const body = document.querySelector(`[data-id="${message.id}"] .body`);
            if (body) body.textContent = message.text;
        } else if (message.sender === currentUser || message.receiver === currentUser) {
            addMessage(message);
        }
        loadUsers();
    };

    // اگر قطع شد، دو ثانیه بعد دوباره وصل شو
    socket.onclose = () => setTimeout(connectSocket, 2000);
}

// ارسال به سرور
function sendData(data) {
    if (socket.readyState !== WebSocket.OPEN) return false;
    socket.send(JSON.stringify(data));
    return true;
}

// ========== پیش‌نمایش فایل ==========
const preview = document.getElementById('preview');
const previewImage = document.getElementById('preview-image');
const previewName = document.getElementById('preview-name');

document.getElementById('attach').onclick = () => fileInput.click();

// با انتخاب فایل چیزی ارسال نمی‌شود، فقط نمایش داده می‌شود
fileInput.onchange = function () {
    const file = fileInput.files[0];
    if (!file) return clearPreview();

    const isImage = file.type.startsWith('image/');
    URL.revokeObjectURL(previewImage.src);  // آزاد کردن عکس قبلی
    if (isImage) previewImage.src = URL.createObjectURL(file);  // آدرس موقت داخل مرورگر

    previewImage.hidden = !isImage;
    previewName.hidden = isImage;
    previewName.textContent = file.name;
    preview.hidden = false;
};

function clearPreview() {
    fileInput.value = '';
    preview.hidden = true;
}

document.getElementById('preview-cancel').onclick = clearPreview;

// ========== ارسال فایل (با HTTP) ==========
async function uploadFile(file, receiver) {
    const formData = new FormData();
    formData.append('file', file);

    const response = await fetch(`/upload/${encodeURIComponent(receiver)}/`, {
        method: 'POST',
        headers: { 'X-CSRFToken': csrfToken },
        body: formData,
    });
    if (!response.ok) alert((await response.json()).error);
}

// ========== دکمه ارسال ==========
sendForm.addEventListener('submit', function (event) {
    event.preventDefault();  // صفحه رفرش نشود

    const file = fileInput.files[0];
    if (file) {
        uploadFile(file, currentUser);
        clearPreview();
    }

    const text = textInput.value.trim();
    if (text && sendData({ to: currentUser, text: text })) {
        textInput.value = '';
    }
});

// ========== ارسال موقعیت مکانی ==========
document.getElementById('location').onclick = function () {
    const receiver = currentUser;  // گیرنده را همین لحظه نگه می‌داریم

    // ۲. اگر موقعیت پیدا شد
    function onSuccess(position) {
        sendData({
            to: receiver,
            latitude: position.coords.latitude,    // عرض جغرافیایی
            longitude: position.coords.longitude,  // طول جغرافیایی
        });
    }

    // ۳. اگر خطا رخ داد
    function onError(error) {
        alert('دریافت موقعیت ممکن نشد: ' + error.message);
    }

    // ۱. درخواست موقعیت از مرورگر (بار اول از کاربر اجازه می‌گیرد)
    navigator.geolocation.getCurrentPosition(onSuccess, onError, { timeout: 15000 });
};

// ========== ویرایش پیام ==========
async function editMessage(id) {
    const body = document.querySelector(`[data-id="${id}"] .body`);
    const text = prompt('متن جدید پیام:', body.textContent);
    if (text === null || !text.trim()) return;  // انصراف یا متن خالی

    const formData = new FormData();
    formData.append('text', text);

    const response = await fetch(`/edit/${id}/`, {
        method: 'POST',
        headers: { 'X-CSRFToken': csrfToken },
        body: formData,
    });
    if (!response.ok) alert('ویرایش پیام انجام نشد');
}

// ========== حذف پیام ==========
async function deleteMessage(id) {
    if (!confirm('این پیام برای هر دو طرف حذف شود؟')) return;

    const response = await fetch(`/delete/${id}/`, {
        method: 'POST',
        headers: { 'X-CSRFToken': csrfToken },
    });
    if (!response.ok) alert('حذف پیام انجام نشد');
}

// ========== منوی اطلاعات کاربر ==========
const menu = document.getElementById('menu');
const menuButton = document.getElementById('menu-open');

// تاریخ را به شمسی نمایش می‌دهد
function formatDate(value) {
    return value ? new Date(value).toLocaleDateString('fa-IR') : 'هنوز وارد نشده';
}

menuButton.onclick = async function () {
    const response = await fetch(`/info/${encodeURIComponent(currentUser)}/`);
    const user = await response.json();

    document.getElementById('info-username').textContent = user.username;
    document.getElementById('info-name').textContent = user.full_name || 'ثبت نشده';
    document.getElementById('info-joined').textContent = formatDate(user.date_joined);
    document.getElementById('info-login').textContent = formatDate(user.last_login);
    menu.showModal();
};

document.getElementById('menu-close').onclick = () => menu.close();

document.getElementById('clear-all').onclick = async function () {
    if (!confirm('کل پیام‌های این گفت‌وگو برای هر دو طرف حذف شود؟')) return;

    const response = await fetch(`/clear/${encodeURIComponent(currentUser)}/`, {
        method: 'POST',
        headers: { 'X-CSRFToken': csrfToken },
    });
    if (response.ok) menu.close();
    else alert('حذف پیام‌ها انجام نشد');
};

// ========== شروع برنامه ==========
searchInput.addEventListener('input', loadUsers);
document.getElementById('back').onclick = () => app.classList.remove('chat-open');

const myAvatar = document.getElementById('my-avatar');
setAvatar(myAvatar, myAvatar.dataset.name);
connectSocket();
loadUsers();
