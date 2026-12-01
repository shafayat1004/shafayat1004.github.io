function navbarMod() {
    if(isMobile){
        navbar.classList.add("fixed-bottom");
        navbar.classList.remove("sticky-top");
    }
    else{
        navbar.classList.remove("fixed-bottom");
        navbar.classList.add("sticky-top");
    }
}

let navbar = document.querySelector(".navbar");
// Phones, also on their side: the bar sits at the bottom, so opening the menu covers the page
// instead of pushing it down
const mobileQuery = window.matchMedia("only screen and (max-width: 760px), only screen and (max-height: 500px) and (orientation: landscape)");
let isMobile = mobileQuery.matches;
navbarMod();
mobileQuery.addEventListener("change", e => { isMobile = e.matches; navbarMod(); });

let navbarBrand = document.querySelector(".navbar-brand");
let navPills = document.querySelectorAll(".nav-link");

navPills.forEach(navPill => {
    navPill.addEventListener("click", changeNavbarBrand);
    navPill.addEventListener("click", collapseNavbar);
});

function collapseNavbar() {
    // Collapse the navbar on mobile when a link is clicked; through Bootstrap, so the toggler's aria-expanded follows
    let navbarCollapse = document.querySelector(".navbar-collapse");
    if (navbarCollapse.classList.contains("show")) {
        bootstrap.Collapse.getOrCreateInstance(navbarCollapse, { toggle: false }).hide();
    }
}

// Safari does not focus a button on click: keep focus on the menu button while its menu is open
document.querySelector(".navbar-collapse").addEventListener("shown.bs.collapse", () => {
    if (document.activeElement === document.body) document.querySelector(".navbar-toggler").focus({ preventScroll: true });
});

// Escape closes the open menu and puts focus back on its button
document.addEventListener("keydown", e => {
    if (e.key !== "Escape") return;
    let navbarCollapse = document.querySelector(".navbar-collapse");
    if (!navbarCollapse.classList.contains("show")) return;
    collapseNavbar();
    document.querySelector(".navbar-toggler").focus();
});

function changeNavbarBrand() {
    let activePill = document.querySelector(".nav-link.active");
    let activePillID = activePill.id
    switch (activePillID) {
        case "personal-tab":
            navbarBrand.innerHTML = ("Mir Shafayat Ahmed")
            break;
        case "education-tab":
            navbarBrand.innerHTML = ("Education")
            break;
        case "work-experience-tab":
            navbarBrand.innerHTML = ("Work Experience")
            break;
        case "projects-tab":
            navbarBrand.innerHTML = ("Projects")
            break;
        case "cv-tab":
            navbarBrand.innerHTML = ("Resume")
            break;
        default:
            navbarBrand.innerHTML = ("Mir Shafayat Ahmed")
            break;
    }
}

function printResumeFromIframe() {
    const frame = document.getElementById("cv-iframe");
    if (frame && frame.contentWindow && frame.contentDocument) {
        const doPrint = () => {
            frame.contentWindow.focus();
            frame.contentWindow.print();
        };

        if (frame.contentDocument.readyState === "complete") {
            doPrint();
        } else {
            frame.addEventListener("load", doPrint, { once: true });
        }
        return;
    }
    window.alert("Resume is still loading. Please try again.");
}

function downloadResumePdf() {
    const link = document.createElement("a");
    link.href = "static/resume.pdf";
    link.download = "Mir_Shafayat_Ahmed_Resume.pdf";
    document.body.appendChild(link);
    link.click();
    link.remove();
}

const cvPrintBtn = document.getElementById("cv-print-btn");
const cvDownloadBtn = document.getElementById("cv-download-btn");

if (cvPrintBtn) {
    cvPrintBtn.addEventListener("click", printResumeFromIframe);
}

if (cvDownloadBtn) {
    cvDownloadBtn.addEventListener("click", downloadResumePdf);
}

// Dark mode toggle
const darkToggle = document.getElementById("dark-mode-toggle");
const html = document.documentElement;

function applyTheme(theme) {
    html.setAttribute("data-theme", theme);
    const icon = document.getElementById("toggle-icon");
    if (icon) icon.textContent = theme === "dark" ? "☀️" : "🌙";
    darkToggle.title = theme === "dark" ? "Switch to light mode" : "Switch to dark mode";
    darkToggle.setAttribute("aria-pressed", theme === "dark" ? "true" : "false");
}

// localStorage can throw (private windows, blocked site data): the page works without it
let saved = null;
try { saved = localStorage.getItem("theme"); } catch (e) {}
applyTheme(saved || "light");

darkToggle.addEventListener("click", () => {
    const next = html.getAttribute("data-theme") === "dark" ? "light" : "dark";
    applyTheme(next);
    try { localStorage.setItem("theme", next); } catch (e) {}
});

// Background video: the poster shows at first paint; the video loads only after the page has,
// a smaller file on phones, and not at all with reduced motion or Data Saver on
function startBackgroundVideo() {
    const video = document.getElementById("myVideo");
    if (!video) return;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const saveData = navigator.connection && navigator.connection.saveData;
    if (reducedMotion || saveData) return;
    const small = window.matchMedia("(max-width: 760px)").matches;
    video.src = small ? video.dataset.srcSmall : video.dataset.src;
    video.play().catch(() => {});
}

// Reduced motion: carousels stay put and move only with their arrows (WCAG 2.2.2)
if (window.matchMedia("(prefers-reduced-motion: reduce)").matches && window.bootstrap) {
    document.querySelectorAll(".carousel").forEach(el => {
        el.removeAttribute("data-bs-ride");
        bootstrap.Carousel.getOrCreateInstance(el, { ride: false, interval: false }).pause();
    });
}

if (document.readyState === "complete") {
    startBackgroundVideo();
} else {
    window.addEventListener("load", startBackgroundVideo, { once: true });
}