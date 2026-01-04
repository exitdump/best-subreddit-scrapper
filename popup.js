let scraping = false;
let subreddits = [];

document.getElementById("startBtn").addEventListener("click", startScraping);
document.getElementById("stopBtn").addEventListener("click", stopScraping);
document.getElementById("clearBtn").addEventListener("click", clearData);
document
  .getElementById("exportJSON")
  .addEventListener("click", () => exportData("json"));
document
  .getElementById("exportCSV")
  .addEventListener("click", () => exportData("csv"));
document
  .getElementById("exportXLSX")
  .addEventListener("click", () => exportData("xlsx"));

// Load saved data on startup
loadData();

function loadData() {
  chrome.storage.local.get(["subreddits"], (result) => {
    if (result.subreddits) {
      subreddits = result.subreddits;
      updateUI();
    }
  });
}

function saveData() {
  chrome.storage.local.set({ subreddits: subreddits });
}

async function startScraping() {
  const startPage = parseInt(document.getElementById("startPage").value);
  const endPage = parseInt(document.getElementById("endPage").value);

  if (
    isNaN(startPage) ||
    isNaN(endPage) ||
    startPage < 1 ||
    endPage < startPage
  ) {
    setStatus("Invalid page numbers");
    return;
  }

  scraping = true;
  subreddits = [];
  document.getElementById("startBtn").disabled = true;
  document.getElementById("stopBtn").disabled = false;

  for (let page = startPage; page <= endPage; page++) {
    if (!scraping) break;

    setStatus(`Scraping page ${page}...`);
    await scrapePage(page, page - startPage + 1);

    // Small delay between requests
    await new Promise((r) => setTimeout(r, 1500));
  }

  if (scraping) {
    setStatus(`✓ Done! Found ${subreddits.length} subreddits`);
  }

  document.getElementById("startBtn").disabled = false;
  document.getElementById("stopBtn").disabled = true;
  scraping = false;
  saveData();
}

function stopScraping() {
  scraping = false;
  setStatus("Stopped");
  document.getElementById("startBtn").disabled = false;
  document.getElementById("stopBtn").disabled = true;
  saveData();
}

function clearData() {
  if (confirm("Clear all scraped data?")) {
    subreddits = [];
    chrome.storage.local.set({ subreddits: [] });
    updateUI();
    setStatus("Data cleared");
  }
}

async function scrapePage(pageNum, rank) {
  try {
    const url = `https://www.reddit.com/best/communities/${pageNum}`;
    const response = await fetch(url);
    const html = await response.text();

    const parser = new DOMParser();
    const doc = parser.parseFromString(html, "text/html");

    // Find all community cards using data attributes
    const cards = doc.querySelectorAll(
      "div[data-community-id][data-prefixed-name]"
    );
    let itemRank = (pageNum - 1) * 25 + 1;

    if (cards.length === 0) {
      console.log("No cards found");
      return;
    }

    cards.forEach((card) => {
      try {
        // Extract data from attributes
        const name = card.getAttribute("data-prefixed-name") || "";
        const imageUrl = card.getAttribute("data-icon-url") || "";
        const description =
          card.getAttribute("data-public-description-text") || "";
        const membersCount = card.getAttribute("data-subscribers-count") || "";

        // Extract URL from link
        const nameLink = card.querySelector('a[href*="/r/"]');
        const url = nameLink ? nameLink.getAttribute("href") : "";

        // Format members
        const members = membersCount
          ? formatMembers(parseInt(membersCount))
          : "";

        if (name) {
          const item = {
            rank: itemRank,
            name: name.replace("r/", ""),
            url: `https://www.reddit.com${url}`,
            imageUrl: imageUrl,
            members: members,
            description: description,
          };

          // Avoid duplicates
          if (!subreddits.find((s) => s.name === item.name)) {
            subreddits.push(item);
            displaySubreddit(item);
          }

          itemRank++;
        }
      } catch (e) {
        console.error("Error parsing card:", e);
      }
    });

    console.log(`Page ${pageNum}: Found ${cards.length} subreddits`);
  } catch (error) {
    setStatus(`Error scraping page ${pageNum}: ${error.message}`);
    console.error(error);
  }
}

function formatMembers(count) {
  if (count >= 1000000) return (count / 1000000).toFixed(1) + "M";
  if (count >= 1000) return (count / 1000).toFixed(1) + "K";
  return count.toString();
}

function displaySubreddit(item) {
  const resultsDiv = document.getElementById("results");
  const itemEl = document.createElement("div");
  itemEl.className = "subreddit-item";
  itemEl.textContent = `${item.rank}. /r/${item.name} (${item.members})`;
  resultsDiv.appendChild(itemEl);
  resultsDiv.scrollTop = resultsDiv.scrollHeight;
  updateUI();
}

function updateUI() {
  document.getElementById("totalCount").textContent = subreddits.length;
}

function setStatus(text) {
  document.getElementById("status").textContent = text;
}

function exportData(format) {
  if (subreddits.length === 0) {
    alert("No data to export");
    return;
  }

  const timestamp = new Date().toISOString().slice(0, 10);

  if (format === "json") {
    const json = JSON.stringify(subreddits, null, 2);
    downloadFile(json, `subreddits_${timestamp}.json`, "application/json");
  } else if (format === "csv") {
    const csv = [
      "Rank,Name,URL,Image URL,Members,Description",
      ...subreddits.map(
        (s) =>
          `${s.rank},"${s.name}","${s.url}","${s.imageUrl}","${
            s.members
          }","${s.description.replace(/"/g, '""')}"`
      ),
    ].join("\n");
    downloadFile(csv, `subreddits_${timestamp}.csv`, "text/csv");
  } else if (format === "xlsx") {
    const worksheet = XLSX.utils.json_to_sheet(subreddits);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Subreddits");

    // Adjust column widths
    const maxWidth = (arr, idx) =>
      Math.max(...arr.map((v) => String(v[idx] || "").length));
    worksheet["!cols"] = [
      {
        wch:
          maxWidth(
            subreddits.map((s) => [
              s.rank,
              s.name,
              s.url,
              s.imageUrl,
              s.members,
              s.description,
            ]),
            0
          ) + 1,
      },
      { wch: 20 },
      { wch: 40 },
      { wch: 40 },
      { wch: 15 },
      { wch: 40 },
    ];

    XLSX.writeFile(workbook, `subreddits_${timestamp}.xlsx`);
  }
}

function downloadFile(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
