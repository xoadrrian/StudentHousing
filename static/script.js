document.addEventListener("DOMContentLoaded", () => {

 
  // TOAST NOTIFICATIONS

  function showToast(message, isError = false) {
    let container = document.getElementById("toast-container");
    if (!container) {
      container = document.createElement("div");
      container.id = "toast-container";
      container.className = "toast-container";
      document.body.appendChild(container);
    }

    const toast = document.createElement("div");
    toast.className = isError ? "toast error" : "toast";
    toast.textContent = message;
    container.appendChild(toast);

    setTimeout(() => {
      toast.remove();
    }, 3000);
  }

  // NAVIGATION BAR

  const navPlaceholder = document.getElementById("navbar-placeholder");
  if (navPlaceholder) {
    const currentPage = window.location.pathname;
    const isTicketsSection = [
      "/myTickets",
      "/ticketDetails",
      "/repairTicket",
      "/communityComplaint"
    ].includes(currentPage);

    // Takes logged-in user info from data attributes and renders the navigation bar dynamically
    const userName = navPlaceholder.dataset.name;
    const userRole = navPlaceholder.dataset.role;

    // Automatically generate initials (e.g., "Alexandra G." -> "AG")
    const initials = userName
      .split(" ")
      .map(part => part[0])
      .join("")
      .toUpperCase()
      .slice(0, 2);

    navPlaceholder.innerHTML = `
      <header class="navbar">
        <div class="nav-container">
          
          <!-- Left: Brand & Log Out -->
          <div class="nav-left">
            <a href="/" class="brand">BV Housing</a>
            <form method="post" action="/logout" class="logout-form">
              <button type="submit" class="nav-logout">Log out</button>
            </form>
          </div>

          <!-- Center: Navigation Links -->
          <nav class="nav-links">
            <a href="/home" class="nav-link ${currentPage === "/home" ? "active" : ""}">Home</a>
            <a href="/myTickets" class="nav-link ${isTicketsSection ? "active" : ""}">My Tickets</a>
          </nav>

          <!-- Right: User Role, Avatar & Name -->
          <div class="nav-user">
            <span class="role-badge">${userRole}</span>
            <div class="user-avatar">${initials}</div>
            <span class="user-name">${userName}</span>
          </div>

        </div>
      </header>
    `;
  }

  // Get existing tickets from browser memory (or an empty list if none exist yet)
  function getTickets() {
    const saved = localStorage.getItem("bv_tickets");
    return saved ? JSON.parse(saved) : [];
  }

  // Save a new ticket into browser memory
  function saveTicket(newTicket) {
    const tickets = getTickets();
    tickets.push(newTicket);
    localStorage.setItem("bv_tickets", JSON.stringify(tickets));
  }


  // 1. LOGIC FOR TICKET FORM 1 (REPAIR REQUEST)
  const maintenanceForm = document.getElementById("maintenance-form");

  if (maintenanceForm) {
    maintenanceForm.addEventListener("submit", async (event) => {
      event.preventDefault();

      const formData = new FormData();
      formData.append("title", document.getElementById("title").value);
      formData.append("description", document.getElementById("description").value);

      const imageFile = document.getElementById("image").files[0];
      if (imageFile) {
        formData.append("image", imageFile);
      }

      try {
        const response = await fetch("/tickets/submit", {
          method: "POST",
          body: formData
        });

        if (response.ok) {
          showToast("Ticket submitted successfully");
          setTimeout(() => {
            window.location.href = "/myTickets";
          }, 900);
        } else {
          showToast("Ticket submission failed", true);
        }
      } catch (error) {
        console.error(error);
        showToast("An error occurred while submitting", true);
      }
    });
  }

const imageInput = document.getElementById("image");
const imagePreview = document.getElementById("image-preview");

if (imageInput && imagePreview) {

    imageInput.addEventListener("change", () => {

        const file = imageInput.files[0];

        if (file) {

            const imageUrl =
                URL.createObjectURL(file);

            imagePreview.src = imageUrl;
            imagePreview.style.display = "block";

        } else {

            imagePreview.style.display = "none";

        }

    });

}


  // 2. LOGIC FOR TICKET FORM 2 (COMMUNITY)

const communityForm =
    document.getElementById("community-form");

if (communityForm) {

    communityForm.addEventListener(
        "submit",
        async (event) => {

            event.preventDefault();

            const title =
                document.getElementById("title").value;

            const description =
                document.getElementById("description").value;

            const formData =
                new FormData();

            formData.append(
                "title",
                title
            );

            formData.append(
                "description",
                description
            );

            try {

                const response =
                    await fetch(
                        "/tickets/submit",
                        {
                            method: "POST",
                            body: formData
                        }
                    );

                if (response.ok) {

                    showToast(
                        "Complaint submitted successfully"
                    );

                    setTimeout(() => {

                        window.location.href =
                            "/myTickets";

                    }, 900);

                } else {

                    showToast(
                        "Complaint submission failed",
                        true
                    );

                }

            } catch (error) {

                console.error(error);

                showToast(
                    "An error occurred while submitting",
                    true
                );

            }

        }
    );

}


  // 3. LOGIC FOR MY TICKETS PAGE (DISPLAYING)

  const maintenanceList = document.getElementById("maintenance-reports-list");
  const communityList = document.getElementById("community-reports-list");

if (maintenanceList && communityList) {

    fetch("/tickets/mine")
        .then(response => response.json())
        .then(tickets => {

            tickets.forEach((ticket) => {
      const ticketCard = document.createElement("div");
      ticketCard.className = "report-item";
      ticketCard.innerHTML = `
        <h3>${ticket.title}</h3>
        <p>${ticket.description}</p>
      `;

      ticketCard.addEventListener("click", () => {
        localStorage.setItem("selected_ticket_id", ticket.id);
        window.location.href = "/ticketDetails";
      });

      maintenanceList.appendChild(ticketCard);
    });

            if (!maintenanceList.children.length) {
                maintenanceList.innerHTML =
                    `<p class="empty-note">No repair requests yet.</p>`;
            }

            if (!communityList.children.length) {
                communityList.innerHTML =
                    `<p class="empty-note">No community complaints yet.</p>`;
            }

        })
        .catch(error => {
            console.error("Could not load tickets:", error);
        });
}


  // 4. LOGIC FOR TICKET DETAILS & CHAT PANEL
  
const detailsContent =
    document.getElementById("ticket-details-content");

if (detailsContent) {

    const selectedId =
        Number(localStorage.getItem("selected_ticket_id"));

    fetch(`/tickets/${selectedId}`)
        .then(response => response.json())
        .then(ticket => {

            document.getElementById("ticket-title")
                .textContent = ticket.title;

            document.getElementById("ticket-description")
                .textContent = ticket.description;

            document.getElementById("ticket-category")
                .textContent = ticket.status;

            if (ticket.photo_path) {

                const imgSection =
                    document.getElementById("ticket-image-section");

                const imgTag =
                    document.getElementById("ticket-image");

                imgTag.src = ticket.photo_path;

                imgSection.classList.remove("hidden");

            }

        })
        .catch(error => {

            console.error(
                "Could not load ticket details",
                error
            );

        });

}

    // Chat Panel Logic
    const chatForm = document.getElementById("chat-form");
    const chatMessages = document.getElementById("chat-messages");
    const chatKey = `bv_chat_${selectedId}`;

    function renderMessages() {
      const saved = JSON.parse(localStorage.getItem(chatKey) || "[]");
      if (!saved.length) {
       chatMessages.innerHTML =
    `<p class="empty-note">
        No messages yet. Start the conversation below.
     </p>`; 
        return;
      }
      chatMessages.innerHTML = saved
    .map(
        (msg) =>
            `<div class="chat-bubble ${msg.sender}">${msg.text}</div>`
    )
    .join("");
      chatMessages.scrollTop = chatMessages.scrollHeight;
    }

    if (chatForm && chatMessages) {
      renderMessages();
      chatForm.addEventListener("submit", (e) => {
        e.preventDefault();
        const input = document.getElementById("chat-input");
        const text = input.value.trim();
        if (!text) return;

        const saved = JSON.parse(localStorage.getItem(chatKey) || "[]");
        saved.push({ sender: "mine", text });
        localStorage.setItem(chatKey, JSON.stringify(saved));
        input.value = "";
        renderMessages();
      });
    }
  }

  
  // 5. ROOM ENVIRONMENT (LIVE SENSOR DATA)

  const envTemp = document.getElementById("env-temp");
  if (envTemp) {
    const liveBadge = document.getElementById("sensor-live-status");
    const MAX_AGE_MINUTES = 10;

    function setStatus(id, level, text) {
      const el = document.getElementById(id);
      el.className = "env-status status-" + level;
      el.textContent = text;
      el.hidden = false;
    }

    function setLiveBadge(isLive) {
      if (!liveBadge) return;
      if (isLive) {
        liveBadge.className = "sensor-badge live";
        liveBadge.textContent = "Current status";
      } else {
        liveBadge.className = "sensor-badge outdated";
        liveBadge.textContent = "Outdated status";
      }
    }

    // Read the time as UTC, even if the time zone is missing
    function parseTimestamp(rawTime) {
      if (typeof rawTime !== "string") return NaN;
      const hasTimezone = /Z|[+-]\d{2}:?\d{2}$/.test(rawTime);
      return new Date(hasTimezone ? rawTime : rawTime + "Z").getTime();
    }

    // Hide all numbers and labels when there is no fresh reading
    function hideReadings() {
      envTemp.textContent = "-- °C";
      document.getElementById("env-humidity").textContent = "-- %";
      document.getElementById("env-co2").textContent = "-- ppm";
      ["env-temp-status", "env-humidity-status", "env-co2-status"].forEach((id) => {
        document.getElementById(id).hidden = true;
      });
    }

    async function loadEnvironment() {
      try {
        const res = await fetch("/api/sensors/my-room/latest");
        if (!res.ok) {
          setLiveBadge(false);
          hideReadings();
          return;
        }
        const r = await res.json();

        // How old is this reading? (measured_at comes from the database)
        const ageInMinutes = (Date.now() - parseTimestamp(r.measured_at)) / (1000 * 60);
        const isLive = !isNaN(ageInMinutes) && ageInMinutes <= MAX_AGE_MINUTES;
        setLiveBadge(isLive);
        if (!isLive) {
          hideReadings();
          return;
        }

        envTemp.textContent = `${Number(r.temperature_c).toFixed(1)} °C`;
        document.getElementById("env-humidity").textContent = `${Math.round(r.humidity_pct)} %`;
        document.getElementById("env-co2").textContent = `${r.co2_ppm} ppm`;

        const t = r.temperature_c;
        if (t >= 19 && t <= 24) setStatus("env-temp-status", "good", "Comfortable");
        else if (t >= 16 && t <= 27) setStatus("env-temp-status", "warning", t < 19 ? "A bit cold" : "A bit warm");
        else setStatus("env-temp-status", "alert", t < 16 ? "Too cold" : "Too hot");

        const h = r.humidity_pct;
        if (h >= 30 && h <= 60) setStatus("env-humidity-status", "good", "Good");
        else if (h >= 20 && h <= 70) setStatus("env-humidity-status", "warning", h < 30 ? "Dry" : "Humid");
        else setStatus("env-humidity-status", "alert", h < 20 ? "Very dry" : "Very humid");

        const c = r.co2_ppm;
        if (c < 1000) setStatus("env-co2-status", "good", "Fresh air");
        else if (c < 1500) setStatus("env-co2-status", "warning", "Open a window");
        else setStatus("env-co2-status", "alert", "Ventilate now");
      } catch (e) {
        console.error("Could not load sensor data", e);
        setLiveBadge(false);
        hideReadings();
      }
    }

    loadEnvironment();
    setInterval(loadEnvironment, 10000);
  }
});
