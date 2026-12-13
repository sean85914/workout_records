export function showToast(message, variant = "", duration = 2000) {
    const container = document.querySelector(".toast-container");
    const toast = document.createElement("div");
    toast.className = `toast ${variant ? `toast--${variant}` : ""}`.trim();
    toast.textContent = message;
    toast.setAttribute("role", "status");
    toast.setAttribute("aria-live", "polite");

    container.appendChild(toast);
    requestAnimationFrame(() => toast.classList.add("show"));

    setTimeout(() => {
        toast.classList.remove("show");
        toast.addEventListener("transitionend", () => toast.remove(), { once: true });
    }, duration);
}
