const nameText = "Dhanush P Reji";
let i = 0;

document.addEventListener("DOMContentLoaded", () => {

  // ── Typing animation for Hero ────────────────────────────────
  const nameEl = document.getElementById("name");
  function typeName() {
    if (i < nameText.length) {
      nameEl.textContent += nameText.charAt(i);
      i++;
      setTimeout(typeName, 100);
    }
  }
  typeName();

  // ── Theme toggle (dark / light) ──────────────────────────────
  const themeToggle = document.getElementById("theme-toggle");
  const themeIcon   = document.getElementById("theme-icon");

  function applyTheme(dark) {
    document.body.classList.toggle("dark-mode", dark);
    if (themeIcon) {
      themeIcon.textContent = dark ? "light_mode" : "dark_mode";
    }
  }

  // Determine initial theme: saved preference → OS preference → time
  function getInitialDark() {
    const saved = localStorage.getItem("theme");
    if (saved === "dark")  return true;
    if (saved === "light") return false;
    // OS colour scheme preference
    if (window.matchMedia) {
      if (window.matchMedia("(prefers-color-scheme: dark)").matches)  return true;
      if (window.matchMedia("(prefers-color-scheme: light)").matches) return false;
    }
    // Fall back to time-of-day
    const hour = new Date().getHours();
    return hour < 6 || hour >= 18;
  }

  applyTheme(getInitialDark());

  if (themeToggle) {
    themeToggle.addEventListener("click", () => {
      const isDark = !document.body.classList.contains("dark-mode");
      applyTheme(isDark);
      localStorage.setItem("theme", isDark ? "dark" : "light");
    });
  }

  // ── Live clock ───────────────────────────────────────────────
  const clockEl = document.getElementById("live-clock");
  function updateClock() {
    const now  = new Date();
    const hh   = now.getHours().toString().padStart(2, "0");
    const mm   = now.getMinutes().toString().padStart(2, "0");
    if (clockEl) clockEl.textContent = `${hh}:${mm}`;
  }
  updateClock();
  setInterval(updateClock, 1000);

  // ── Top App Bar — raised on scroll ───────────────────────────
  const appBar = document.querySelector(".top-app-bar");
  if (appBar) {
    const onScroll = () => {
      appBar.classList.toggle("scrolled", window.scrollY > 8);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
  }

  // ── Project image modal ──────────────────────────────────────
  const modal    = document.getElementById("imgModal");
  const modalImg = document.getElementById("modalImg");

  document.querySelectorAll(".project-image").forEach(img => {
    img.addEventListener("click", (e) => {
      if (modalImg) modalImg.src = e.target.src;
      if (modal)    modal.style.display = "flex";
    });
  });

  // ── Scroll reveal (staggered) ────────────────────────────────
  const revealObserver = new IntersectionObserver((entries, observer) => {
    entries.forEach((entry, index) => {
      if (entry.isIntersecting) {
        setTimeout(() => {
          entry.target.classList.add("active");
        }, index * 80);
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.1 });

  document.querySelectorAll(".md-card, .content-section").forEach(el => {
    el.classList.add("reveal");
    revealObserver.observe(el);
  });

  // ── Footer year ──────────────────────────────────────────────
  const currentYearEl = document.getElementById("currentYear");
  if (currentYearEl) {
    currentYearEl.textContent = new Date().getFullYear();
  }

});

// ── Modal close (global, called from onclick) ────────────────
function closeImage() {
  const modal = document.getElementById("imgModal");
  if (modal) modal.style.display = "none";
}
