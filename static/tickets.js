// ==========================================
// TICKETS: lists, details, assigning, status and chat
// Each page says which one it is with <body data-page="...">
// ==========================================
document.addEventListener("DOMContentLoaded", () => {
  const page = document.body.dataset.page;
  if (!page) return;

  const CATEGORY_TEXT = { repair: "Repair request", community: "Community complaint" };
  const BUTTON_TEXT = { open: "Reopen", in_progress: "Start work", resolved: "Mark resolved" };
  const STATUS_TEXT = { open: "Open", assigned: "Assigned", in_progress: "In progress", resolved: "Resolved" };

  // ---------- small helpers ----------

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function badge(status) {
    return el("span", "tk-badge " + status, STATUS_TEXT[status] || status);
  }

  function niceDate(iso) {
    if (!iso) return "";
    return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  }

  function niceTime(iso) {
    if (!iso) return "";
    return new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  }

  async function getJSON(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(url + " → " + res.status);
    return res.json();
  }

  async function postForm(url, fields) {
    const form = new FormData();
    for (const [key, value] of Object.entries(fields)) form.append(key, value);
    const res = await fetch(url, { method: "POST", body: form });
    if (!res.ok) {
      const error = await res.json().catch(() => ({}));
      throw new Error(error.detail || "Something went wrong");
    }
    return res.json();
  }

  function toast(message, isError) {
    if (typeof window.showToast === "function") window.showToast(message, isError);
    else if (isError) alert(message);
  }

  // One clickable card in a list
  function ticketCard(t, subLine, link) {
    const card = el("div", "report-item");
    const top = el("div", "tk-card-top");
    top.append(el("h3", null, t.title), badge(t.status));
    card.append(top, el("p", null, t.description), el("span", "tk-sub", subLine));
    card.addEventListener("click", () => { window.location.href = link; });
    return card;
  }

  // Fill the repair list and the complaint list (+ their counters)
  function fillTwoLists(tickets, subLineFor, linkFor) {
    const lists = {
      repair: document.getElementById("maintenance-reports-list"),
      community: document.getElementById("community-reports-list"),
    };
    const counts = {
      repair: document.getElementById("repair-count"),
      community: document.getElementById("community-count"),
    };
    for (const category of ["repair", "community"]) {
      const mine = tickets.filter((t) => t.category === category);
      lists[category].innerHTML = "";
      if (counts[category]) counts[category].textContent = mine.length;
      if (mine.length === 0) {
        lists[category].appendChild(el("p", "empty-note",
          category === "repair" ? "No repair requests yet." : "No community complaints yet."));
      }
      for (const t of mine) lists[category].appendChild(ticketCard(t, subLineFor(t), linkFor(t)));
    }
  }

  // ---------- LIST PAGES ----------

  // Tenant: My Tickets
  if (page === "tenant-tickets") {
    getJSON("/tickets/mine")
      .then((tickets) => fillTwoLists(
        tickets,
        (t) => niceDate(t.created_at) + (t.worker_name ? " · Worker: " + t.worker_name : ""),
        (t) => "/ticketDetails?id=" + t.id,
      ))
      .catch((e) => console.error("Could not load tickets", e));
  }

  // Manager: tickets from their buildings
  if (page === "manager-tickets") {
    getJSON("/tickets/manage")
      .then((tickets) => fillTwoLists(
        tickets,
        (t) => {
          const who = `${t.tenant_name} · Room ${t.room_number ?? "?"} · ${niceDate(t.created_at)}`;
          if (t.category !== "repair") return who;
          return who + " · " + (t.worker_name ? "Worker: " + t.worker_name : "Not assigned");
        },
        (t) => "/managerTicket?id=" + t.id,
      ))
      .catch((e) => console.error("Could not load tickets", e));
  }

  // Worker: tickets assigned to them
  if (page === "worker-tickets") {
    const list = document.getElementById("worker-tickets-list");
    const count = document.getElementById("worker-count");
    getJSON("/tickets/assigned")
      .then((tickets) => {
        list.innerHTML = "";
        if (count) count.textContent = tickets.length;
        if (tickets.length === 0) list.appendChild(el("p", "empty-note", "No tasks assigned to you yet."));
        for (const t of tickets) {
          const sub = `${t.tenant_name} · Room ${t.room_number ?? "?"} · ${niceDate(t.created_at)}`;
          list.appendChild(ticketCard(t, sub, "/ticketDetails?id=" + t.id));
        }
      })
      .catch((e) => console.error("Could not load tasks", e));
  }

  // ---------- ONE TICKET (tenant, worker and manager) ----------

  if (page === "ticket" || page === "manager-ticket") {
    const ticketId = new URLSearchParams(window.location.search).get("id");
    if (!ticketId) return;

    async function loadTicket() {
      let t;
      try {
        t = await getJSON(`/tickets/${ticketId}`);
      } catch (e) {
        document.getElementById("ticket-title").textContent = "Ticket not found";
        return;
      }

      document.getElementById("ticket-title").textContent = t.title;
      document.getElementById("ticket-description").textContent = t.description;
      document.getElementById("ticket-category").textContent = CATEGORY_TEXT[t.category] || t.category;

      const statusSpot = document.getElementById("ticket-status");
      if (statusSpot) { statusSpot.innerHTML = ""; statusSpot.appendChild(badge(t.status)); }

      const meta = document.getElementById("ticket-meta");
      if (meta) {
        const parts = [`${t.tenant_name} · Room ${t.room_number ?? "?"}`, niceDate(t.created_at)];
        if (t.category === "repair") parts.push(t.worker_name ? "Worker: " + t.worker_name : "No worker yet");
        meta.textContent = parts.join(" · ");
      }

      if (t.photo_url) {
        document.getElementById("ticket-image").src = t.photo_url;
        document.getElementById("ticket-image-section").classList.remove("hidden");
      }

      showStatusButtons(t);
      showAssign(t);
      showChat(t);
    }

    // Status buttons (only for whoever may change the status)
    function showStatusButtons(t) {
      const box = document.getElementById("status-actions");
      if (!box) return;
      box.innerHTML = "";
      const choices = t.allowed_statuses.filter((s) => s !== t.status);
      box.hidden = choices.length === 0;
      for (const status of choices) {
        const label = t.my_part === "manager" && status === "in_progress" ? "Mark in progress" : BUTTON_TEXT[status];
        const button = el("button", "tk-btn" + (status === "resolved" ? " primary" : ""), label);
        button.type = "button";
        button.addEventListener("click", async () => {
          try {
            await postForm(`/tickets/${ticketId}/status`, { status });
            toast("Status updated");
            loadTicket();
          } catch (e) {
            toast(e.message, true);
          }
        });
        box.appendChild(button);
      }
    }

    // Manager: pick a worker for a repair
    async function showAssign(t) {
      const section = document.getElementById("assign-section");
      if (!section) return;
      section.hidden = !t.can_assign;
      if (!t.can_assign) return;

      const select = document.getElementById("assigned-worker");
      const workers = await getJSON("/tickets/workers");
      select.innerHTML = '<option value="" disabled>Select a worker...</option>';
      for (const w of workers) {
        const option = el("option", null, w.name);
        option.value = w.id;
        select.appendChild(option);
      }
      select.value = t.worker_id || "";

      const button = document.getElementById("btn-assign");
      button.onclick = async () => {
        if (!select.value) return toast("Pick a worker first", true);
        try {
          await postForm(`/tickets/${ticketId}/assign`, { worker_id: select.value });
          toast("Worker assigned");
          loadTicket();
        } catch (e) {
          toast(e.message, true);
        }
      };
    }

    // Chat (repair: tenant ↔ worker, complaint: tenant ↔ manager)
    let chatTimer = null;

    function showChat(t) {
      const card = document.getElementById("chat-card");
      const header = document.getElementById("chat-header");
      const messages = document.getElementById("chat-messages");
      const form = document.getElementById("chat-form");
      if (!card || !messages || !form) return;

      if (!t.chat_with) {
        // Tenant waiting for a worker: explain. Manager on a repair: no chat.
        if (t.my_part === "tenant") {
          card.hidden = false;
          if (header) header.textContent = "Chat";
          messages.innerHTML = "";
          messages.appendChild(el("p", "empty-note", "The chat opens once a worker is assigned."));
          form.hidden = true;
        } else {
          card.hidden = true;
        }
        return;
      }

      card.hidden = false;
        form.hidden = t.chat_closed; // no new messages once the ticket is resolved
      if (header) header.textContent = "Chat with " + t.chat_with + (t.chat_closed ? " (closed)" : "");

            let lastSeen = ""; // remembers what is on screen, so we only redraw when something changed

      function bubble(text, mine, footer) {
        const b = el("div", "chat-bubble " + (mine ? "mine" : "other"), text);
        b.appendChild(el("span", "tk-sub", footer));
        return b;
      }

      function draw(list) {
        messages.innerHTML = "";
        if (list.length === 0) {
          messages.appendChild(el("p", "empty-note", "No messages yet. Start the conversation below."));
        }
        for (const m of list) {
          messages.appendChild(bubble(m.body, m.is_mine, (m.is_mine ? "You" : m.sender_name) + " · " + niceTime(m.sent_at)));
        }
        if (t.chat_closed) {
          messages.appendChild(el("p", "empty-note", "This ticket is resolved, so the chat is closed."));
        }
        messages.scrollTop = messages.scrollHeight;
      }

      async function loadMessages() {
        try {
          const list = await getJSON(`/tickets/${ticketId}/messages`);
          const now = list.length + ":" + (list.length ? list[list.length - 1].id : "");
          if (now !== lastSeen) {   // only redraw if there's something new
            lastSeen = now;
            draw(list);
          }
        } catch (e) {
          console.error("Could not load messages", e);
        }
      }

      form.onsubmit = async (event) => {
        event.preventDefault();
        const input = document.getElementById("chat-input");
        const text = input.value.trim();
        if (!text) return;

        // Show the message straight away, before the server has answered
        input.value = "";
        const pending = bubble(text, true, "Sending…");
        messages.querySelector(".empty-note")?.remove();
        messages.appendChild(pending);
        messages.scrollTop = messages.scrollHeight;

        try {
          await postForm(`/tickets/${ticketId}/messages`, { body: text });
          lastSeen = ""; // force a redraw with the saved message and its real time
          loadMessages();
        } catch (e) {
          pending.remove();
          input.value = text; // give the text back so it isn't lost
          toast(e.message, true);
        }
      };

      loadMessages();
      refreshChat = loadMessages; // the visibility listener below always uses the latest one
      clearInterval(chatTimer);
      // Check for new messages every 3 seconds, but only while the page is visible
      chatTimer = setInterval(() => {
        if (!document.hidden) loadMessages();
      }, 3000);
    }

    // Registered once (showChat runs again after every status change or assignment)
    let refreshChat = null;
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && refreshChat) refreshChat();
    });

    loadTicket();
  }
});