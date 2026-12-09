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
    window.showToast = showToast;


  // NAVIGATION BAR

  const navPlaceholder = document.getElementById("navbar-placeholder");
  if (navPlaceholder) {
    const currentPage = window.location.pathname;

    // Takes logged-in user info from data attributes and renders the navigation bar dynamically
    const userName = navPlaceholder.dataset.name.trim();
    const userRole = navPlaceholder.dataset.role;

    // Automatically generate initials
    const initials = userName
      .split(" ")
      .filter(Boolean)
      .map(part => part[0])
      .join("")
      .toUpperCase()
      .slice(0, 2);

    // The links each role sees: [label, link, pages where that link is highlighted]
    const LINKS_BY_ROLE = {
      tenant: [
        ["Home", "/home", ["/home", "/addItem", "/addChore"]],
        ["My Tickets", "/myTickets", ["/myTickets", "/ticketDetails", "/repairTicket", "/communityComplaint"]],
      ],
      worker: [["My Tasks", "/worker", ["/worker", "/ticketDetails"]]],
      manager: [["Tickets", "/manager", ["/manager", "/managerTicket"]]],
    };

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
          <nav class="nav-links"></nav>

          <!-- Right: User Role, Avatar & Name -->
          <div class="nav-user">
            <span class="role-badge"></span>
            <div class="user-avatar"></div>
            <span class="user-name"></span>
          </div>

        </div>
      </header>
    `;

    // Names go in as text, not HTML, so a name can never inject markup into the page
    const nav = navPlaceholder.querySelector(".nav-links");
    for (const [label, href, activeOn] of LINKS_BY_ROLE[userRole] || []) {
      const link = document.createElement("a");
      link.href = href;
      link.className = "nav-link" + (activeOn.includes(currentPage) ? " active" : "");
      link.textContent = label;
      nav.appendChild(link);
    }
    navPlaceholder.querySelector(".role-badge").textContent =
      userRole.charAt(0).toUpperCase() + userRole.slice(1);
    navPlaceholder.querySelector(".user-avatar").textContent = initials;
    navPlaceholder.querySelector(".user-name").textContent = userName;
  }

  // TICKET FORMS (repair request + community complaint)
  // One handler for both forms. The Save button stays locked while the
  // request runs, so double-clicking can't create the same ticket twice.

  function setupTicketForm(form, category, successText) {
    const saveButton = form.querySelector('button[type="submit"]');

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (saveButton.disabled) return; // already sending

      const formData = new FormData();
      formData.append("title", document.getElementById("title").value);
      formData.append("description", document.getElementById("description").value);
      formData.append("category", category);

      const imageInput = document.getElementById("image");
      const imageFile = imageInput ? imageInput.files[0] : null;
      if (imageFile) formData.append("image", imageFile);

      saveButton.disabled = true;
      try {
        const response = await fetch("/tickets/submit", { method: "POST", body: formData });

        if (response.ok) {
          const result = await response.json().catch(() => ({}));
          if (imageFile && result.photo_saved === false) {
            showToast("Ticket saved, but the photo could not be uploaded", true);
          } else {
            showToast(successText);
          }
          // Keep the button locked: we're leaving the page
          setTimeout(() => { window.location.href = "/myTickets"; }, 900);
          return;
        }

        const error = await response.json().catch(() => ({}));
        showToast(error.detail || "Submission failed", true);
      } catch (error) {
        console.error(error);
        showToast("An error occurred while submitting", true);
      }
      saveButton.disabled = false; // only unlock when it failed, so they can retry
    });
  }

  const maintenanceForm = document.getElementById("maintenance-form");
  if (maintenanceForm) setupTicketForm(maintenanceForm, "repair", "Ticket submitted successfully");

  const communityForm = document.getElementById("community-form");
  if (communityForm) setupTicketForm(communityForm, "community", "Complaint submitted successfully");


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
        if (c < 800) setStatus("env-co2-status", "good", "Fresh air");
        else if (c < 1200) setStatus("env-co2-status", "warning", "Ventilate");
        else setStatus("env-co2-status", "alert", "Ventilate now");
      } catch (e) {
        console.error("Could not load sensor data", e);
        setLiveBadge(false);
        hideReadings();
      }
    }

    loadEnvironment();
    setInterval(loadEnvironment, 30000);
  }
});
