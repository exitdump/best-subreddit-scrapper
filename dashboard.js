let scraping = false;
let subreddits = [];
let lastStartPage = null;
let lastEndPage = null;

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
  chrome.storage.local.get(["subreddits", "pageRange"], (result) => {
    if (result.subreddits) {
      subreddits = result.subreddits;
      updateUI();
    }
    if (result.pageRange) {
      lastStartPage = result.pageRange.start;
      lastEndPage = result.pageRange.end;
      updatePageDisplay();
    }
  });
}

function saveData() {
  chrome.storage.local.set({
    subreddits: subreddits,
    pageRange: {
      start: lastStartPage,
      end: lastEndPage,
    },
  });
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
  lastStartPage = startPage;
  lastEndPage = endPage;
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
    setStatus(
      `Done! Found ${subreddits.length} subreddits (Pages ${lastStartPage}-${lastEndPage})`
    );
    updatePageDisplay();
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

    // Find all community cards using the new structure
    const cards = doc.querySelectorAll(
      "div[data-community-id][data-prefixed-name]"
    );

    if (cards.length === 0) {
      console.log("No cards found on page", pageNum);
      return;
    }

    cards.forEach((card) => {
      try {
        // Extract rank from the first h6 element (the ranking number)
        const rankElement = card.querySelector("h6");
        const itemRank = rankElement ? rankElement.textContent.trim() : "N/A";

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
  itemEl.innerHTML = `<strong>${item.rank}. ${item.name}</strong> (${item.members} members)<br><small>${item.description}</small>`;
  resultsDiv.appendChild(itemEl);
  resultsDiv.scrollTop = resultsDiv.scrollHeight;
  updateUI();
}

function updateUI() {
  document.getElementById("totalCount").textContent = subreddits.length;
}

function updatePageDisplay() {
  if (lastStartPage && lastEndPage) {
    document.querySelector(
      ".count"
    ).innerHTML = `Total: <span>${subreddits.length}</span> subreddits | Pages: <strong>${lastStartPage}-${lastEndPage}</strong>`;
  }
}

function setStatus(text) {
  document.getElementById("status").textContent = text;
}

function exportData(format) {
  if (subreddits.length === 0) {
    alert("No data to export");
    return;
  }

  try {
    const pageRange =
      lastStartPage && lastEndPage ? `_p${lastStartPage}-${lastEndPage}` : "";

    if (format === "json") {
      const json = JSON.stringify(subreddits, null, 2);
      downloadFile(json, `subreddits${pageRange}.json`, "application/json");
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
      downloadFile(csv, `subreddits${pageRange}.csv`, "text/csv");
    }
    setStatus(
      `Exported ${
        subreddits.length
      } subreddits as ${format.toUpperCase()} (Pages ${lastStartPage}-${lastEndPage})`
    );
  } catch (error) {
    console.error("Export error:", error);
    alert(`Export failed: ${error.message}`);
    setStatus("Export failed - see console for details");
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
