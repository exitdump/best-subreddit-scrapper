// Simple popup - just opens the dashboard window
document.addEventListener("DOMContentLoaded", () => {
  openDashboard();
});

function openDashboard() {
  const dashboardUrl = chrome.runtime.getURL("dashboard.html");
  chrome.windows.create({
    url: dashboardUrl,
    type: "popup",
    width: 900,
    height: 800,
  });
  window.close();
}
