const emailEl = document.getElementById("email");
const toneEl = document.getElementById("tone");
const instructionsEl = document.getElementById("instructions");
const outputEl = document.getElementById("output");
const generateBtn = document.getElementById("generateBtn");
const clearBtn = document.getElementById("clearBtn");
const copyBtn = document.getElementById("copyBtn");
const statusEl = document.getElementById("status");
const charCountEl = document.getElementById("charCount");

let controller = null;

function setStatus(text, kind) {
  statusEl.textContent = text;
  statusEl.className = "status" + (kind ? " " + kind : "");
}

function updateCharCount() {
  const n = emailEl.value.length;
  charCountEl.textContent = n + " char" + (n === 1 ? "" : "s");
}

function setBusy(busy) {
  generateBtn.disabled = busy;
  generateBtn.querySelector(".btn-icon").style.display = busy ? "none" : "";
  generateBtn.childNodes[generateBtn.childNodes.length - 1].textContent = busy ? " Generating..." : " Generate reply";
}

async function generate() {
  const email = emailEl.value.trim();
  if (!email) {
    setStatus("Paste an email first.", "error");
    emailEl.focus();
    return;
  }

  if (controller) controller.abort();
  controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 90000);

  outputEl.value = "";
  copyBtn.disabled = true;
  copyBtn.textContent = "Copy";
  copyBtn.classList.remove("copied");
  setBusy(true);
  setStatus("Generating reply...", "working");

  try {
    const res = await fetch("/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: emailEl.value,
        tone: toneEl.value,
        instructions: instructionsEl.value
      }),
      signal: controller.signal
    });

    const contentType = res.headers.get("content-type") || "";
    if (!res.ok && !contentType.includes("text/event-stream")) {
      let msg = "Request failed.";
      if (contentType.includes("application/json")) {
        const data = await res.json().catch(() => ({}));
        msg = data.error || msg;
      } else {
        msg = (await res.text().catch(() => "")) || msg;
      }
      throw new Error(msg);
    }

    if (!contentType.includes("text/event-stream")) {
      const data = await res.json().catch(() => ({}));
      if (data.error) throw new Error(data.error);
      outputEl.value = data.text || "";
    } else {
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let gotDone = false;
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split("\n\n");
        buffer = parts.pop() || "";
        for (const part of parts) {
          const lines = part.split("\n");
          for (const line of lines) {
            if (!line.startsWith("data: ")) continue;
            const payload = line.slice(6).trim();
            if (!payload) continue;
            let evt;
            try { evt = JSON.parse(payload); } catch { continue; }
            if (evt.error) throw new Error(evt.error);
            if (evt.text) {
              outputEl.value += evt.text;
              outputEl.scrollTop = outputEl.scrollHeight;
            }
            if (evt.done) gotDone = true;
          }
        }
      }
      // flush any trailing buffered event
      if (buffer.startsWith("data: ")) {
        try {
          const evt = JSON.parse(buffer.slice(6).trim());
          if (evt.error) throw new Error(evt.error);
          if (evt.text) outputEl.value += evt.text;
          if (evt.done) gotDone = true;
        } catch (e) {
          if (e && e.message && e instanceof Error && !/JSON/.test(e.message)) throw e;
        }
      }
      if (!gotDone && !outputEl.value.trim()) {
        throw new Error("Connection closed before a reply was received. Check the server terminal and your API key/model.");
      }
    }

    if (outputEl.value.trim()) {
      setStatus("Reply ready.", "");
      copyBtn.disabled = false;
    } else {
      setStatus("No reply was generated. Check your API key/model and server terminal.", "error");
    }
  } catch (err) {
    if (err.name === "AbortError") {
      setStatus("Request timed out or was cancelled.", "error");
    } else {
      setStatus(err.message || "Something went wrong.", "error");
    }
  } finally {
    clearTimeout(timeoutId);
    setBusy(false);
    controller = null;
  }
}

generateBtn.addEventListener("click", generate);

clearBtn.addEventListener("click", () => {
  if (controller) controller.abort();
  emailEl.value = "";
  outputEl.value = "";
  instructionsEl.value = "";
  copyBtn.disabled = true;
  copyBtn.textContent = "Copy";
  copyBtn.classList.remove("copied");
  updateCharCount();
  setStatus("Cleared.", "");
  emailEl.focus();
});

copyBtn.addEventListener("click", async () => {
  const text = outputEl.value;
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    copyBtn.textContent = "Copied!";
    copyBtn.classList.add("copied");
    setTimeout(() => {
      copyBtn.textContent = "Copy";
      copyBtn.classList.remove("copied");
    }, 1600);
  } catch {
    outputEl.select();
    document.execCommand("copy");
    copyBtn.textContent = "Copied!";
    setTimeout(() => (copyBtn.textContent = "Copy"), 1600);
  }
});

emailEl.addEventListener("input", updateCharCount);

document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
    e.preventDefault();
    if (!generateBtn.disabled) generate();
  }
});

updateCharCount();
