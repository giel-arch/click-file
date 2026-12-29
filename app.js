import {
    BENCH_SYSTEM_PROMPT,
    buildBenchPrompt,
    extractAssistantContent,
    getPart,
    looksLikePlainNotice,
    MODEL,
    PARTS,
    parseBenchAnswer,
} from "./pen-logic.js";

const API_URL = "https://gen.pollinations.ai/v1/chat/completions";
const REQUEST_TIMEOUT_MS = 45_000;

class AppError extends Error {
    constructor(code, message) {
        super(message);
        this.name = "AppError";
        this.code = code;
    }
}

const dom = {};
let apiKey = null;
let busy = false;
let selectedId = "cam";
const inspected = new Set();

function byId(id) {
    return document.getElementById(id);
}

function cacheDom() {
    Object.assign(dom, {
        connectWrap: document.querySelector(".connect-wrap"),
        penSvg: byId("pen-svg"),
        explodeToggle: byId("explode-toggle"),
        explodeCaption: byId("explode-caption"),
        inspectedCount: byId("inspected-count"),
        partsList: byId("parts-list"),
        detailZone: byId("detail-zone"),
        detailName: byId("detail-name"),
        detailIndex: byId("detail-index"),
        detailRole: byId("detail-role"),
        detailMissing: byId("detail-missing"),
        detailFact: byId("detail-fact"),
        suggestions: byId("suggestions"),
        askForm: byId("ask-form"),
        askInput: byId("ask-input"),
        askButton: byId("ask-button"),
        askError: byId("ask-error"),
        askAnswer: byId("ask-answer"),
        answerText: byId("answer-text"),
        answerParts: byId("answer-parts"),
    });
}

function renderConnection() {
    const dot = document.querySelector(".brand-mark");
    if (dot) dot.classList.toggle("is-connected", Boolean(apiKey));
}

function highlightConnect() {
    window.scrollTo({ top: 0, behavior: "smooth" });
    dom.connectWrap.classList.remove("pulse-attention");
    void dom.connectWrap.offsetWidth;
    dom.connectWrap.classList.add("pulse-attention");
    window.setTimeout(
        () => dom.connectWrap.classList.remove("pulse-attention"),
        1000,
    );
}

function setError(message) {
    dom.askError.hidden = !message;
    dom.askError.textContent = message;
}

function renderPartsList() {
    dom.partsList.replaceChildren(
        ...PARTS.map((part, index) => {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "part-button";
            button.dataset.part = part.id;
            button.setAttribute("aria-pressed", String(part.id === selectedId));

            const num = document.createElement("span");
            num.className = "part-num";
            num.textContent = String(index + 1).padStart(2, "0");
            const name = document.createElement("span");
            name.className = "part-name";
            name.textContent = part.short;
            button.append(num, name);
            button.addEventListener("click", () => selectPart(part.id));
            return button;
        }),
    );
}

function updateInspectedCount() {
    dom.inspectedCount.textContent = `${inspected.size} / ${PARTS.length} inspected`;
}

function selectPart(id) {
    const part = getPart(id);
    if (!part) return;
    selectedId = part.id;
    inspected.add(part.id);
    const index = PARTS.findIndex((item) => item.id === part.id);

    for (const node of dom.penSvg.querySelectorAll(".pen-part")) {
        node.classList.toggle("is-selected", node.dataset.part === part.id);
        node.classList.toggle("is-inspected", inspected.has(node.dataset.part));
    }
    for (const button of dom.partsList.querySelectorAll(".part-button")) {
        const active = button.dataset.part === part.id;
        button.classList.toggle("is-selected", active);
        button.classList.toggle(
            "is-inspected",
            inspected.has(button.dataset.part),
        );
        button.setAttribute("aria-pressed", String(active));
    }

    dom.detailZone.textContent = part.zone;
    dom.detailName.textContent = part.name;
    dom.detailIndex.textContent = `${String(index + 1).padStart(2, "0")} / ${String(PARTS.length).padStart(2, "0")}`;
    dom.detailRole.textContent = part.role;
    dom.detailMissing.textContent = part.ifMissing;
    dom.detailFact.textContent = part.fact;
    updateInspectedCount();
}

function setExploded(next) {
    dom.penSvg.classList.toggle("is-exploded", next);
    dom.explodeToggle.setAttribute("aria-pressed", String(next));
    dom.explodeToggle.textContent = next ? "Slide together" : "Take it apart";
    dom.explodeCaption.textContent = next
        ? "Seven parts pulled apart along one axis."
        : "Assembled view: the cutaway barrel shows how the pieces nest.";
}

function errorDetail(payload) {
    if (typeof payload === "string") return payload;
    const raw =
        payload?.error?.message ??
        payload?.message ??
        payload?.error_description;
    return typeof raw === "string" ? raw : "";
}

async function requestBenchAnswer(question) {
    if (!apiKey) {
        throw new AppError(
            "connect",
            "Connect Pollinations first — use Connect Pollinations in the header.",
        );
    }
    const options = {
        method: "POST",
        headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
        },
        body: JSON.stringify({
            model: MODEL,
            max_tokens: 240,
            temperature: 0.3,
            reasoning_effort: "low",
            response_format: { type: "json_object" },
            messages: [
                { role: "system", content: BENCH_SYSTEM_PROMPT },
                { role: "user", content: buildBenchPrompt(question) },
            ],
        }),
    };
    if (typeof AbortSignal.timeout === "function") {
        options.signal = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
    }

    let response;
    try {
        response = await fetch(API_URL, options);
    } catch (error) {
        throw new AppError(
            "network",
            error?.name === "TimeoutError" || error?.name === "AbortError"
                ? "The bench took too long. Ask again."
                : "Could not reach Pollinations. Check your connection and try again.",
        );
    }

    const rawBody = await response.text().catch(() => "");
    let payload = null;
    try {
        payload = rawBody ? JSON.parse(rawBody) : null;
    } catch {
        payload = null;
    }
    const notice = response.headers.get("X-Pollinations-Notice");
    const plainText = rawBody.replace(/\s+/g, " ").trim().slice(0, 300);

    if (!response.ok) {
        const detail = errorDetail(payload) || (payload ? "" : plainText);
        if (response.status === 401 || response.status === 403) {
            throw new AppError(
                "auth",
                detail && notice
                    ? detail
                    : "Pollinations rejected this key. Disconnect and connect again.",
            );
        }
        if (response.status === 402) {
            throw new AppError(
                "balance",
                detail || "Not enough Pollinations balance for this request.",
            );
        }
        if (response.status === 429) {
            throw new AppError(
                "rate",
                detail ||
                    "Rate limited by Pollinations. Wait a moment and try again.",
            );
        }
        throw new AppError(
            "api",
            detail || `Pollinations returned HTTP ${response.status}.`,
        );
    }

    const content = extractAssistantContent(payload);
    try {
        return parseBenchAnswer(content);
    } catch {
        const message = content.replace(/\s+/g, " ").trim().slice(0, 300);
        if (notice) {
            throw new AppError(
                /balance|quest/i.test(notice) ? "balance" : "api",
                message ||
                    plainText ||
                    "Pollinations could not answer this question.",
            );
        }
        if (!payload && plainText) {
            throw new AppError("balance", plainText);
        }
        if (message && looksLikePlainNotice(message)) {
            throw new AppError("balance", message);
        }
        throw new AppError(
            "invalid",
            "The bench answer was incomplete. Ask again.",
        );
    }
}

function renderAnswer(answer) {
    dom.answerText.textContent = answer.answer;
    dom.answerParts.replaceChildren(
        ...answer.parts.map((id) => {
            const part = getPart(id);
            const button = document.createElement("button");
            button.type = "button";
            button.className = "cite-button";
            button.textContent = `→ ${part?.short ?? id}`;
            button.addEventListener("click", () => selectPart(id));
            return button;
        }),
    );
    dom.askAnswer.hidden = false;
}

async function handleAsk(event) {
    event.preventDefault();
    if (busy) return;
    setError("");
    const question = dom.askInput.value;
    try {
        buildBenchPrompt(question);
    } catch (error) {
        setError(error.message);
        dom.askInput.focus();
        return;
    }
    if (!apiKey) {
        setError(
            "Connect Pollinations first — use Connect Pollinations in the header.",
        );
        highlightConnect();
        return;
    }
    busy = true;
    dom.askButton.disabled = true;
    dom.askButton.textContent = "Checking…";
    dom.askAnswer.hidden = true;
    try {
        const answer = await requestBenchAnswer(question);
        renderAnswer(answer);
    } catch (error) {
        setError(error.message || "Something went wrong. Try again.");
        if (error.code === "connect") highlightConnect();
    } finally {
        busy = false;
        dom.askButton.disabled = false;
        dom.askButton.textContent = "Ask the bench";
    }
}

function bindEvents() {
    dom.explodeToggle.addEventListener("click", () => {
        setExploded(!dom.penSvg.classList.contains("is-exploded"));
    });
    for (const node of dom.penSvg.querySelectorAll(".pen-part")) {
        node.addEventListener("click", () => selectPart(node.dataset.part));
        node.addEventListener("keydown", (event) => {
            if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                selectPart(node.dataset.part);
            }
        });
    }
    dom.suggestions.addEventListener("click", (event) => {
        const chip = event.target.closest(".chip");
        if (!chip) return;
        dom.askInput.value = chip.textContent.trim();
        dom.askInput.focus();
        setError("");
    });
    dom.askForm.addEventListener("submit", handleAsk);
    dom.askInput.addEventListener("input", () => {
        if (!dom.askError.hidden) setError("");
    });
}

function setApiKey(key) {
    const next = typeof key === "string" && key.length > 0 ? key : null;
    if (next === apiKey) return;
    apiKey = next;
    renderConnection();
}

async function setupConnect() {
    try {
        await customElements.whenDefined("polli-connect");
        const widget = document.querySelector("polli-connect");
        if (!widget) return;
        const sync = () =>
            setApiKey(typeof widget.apiKey === "string" ? widget.apiKey : null);
        widget.addEventListener("change", sync);
        sync();
        let attempts = 0;
        const timer = window.setInterval(() => {
            attempts += 1;
            if (widget.apiKey) {
                sync();
                window.clearInterval(timer);
            } else if (attempts >= 20) {
                window.clearInterval(timer);
            }
        }, 250);
    } catch {
        // The connect script is optional until the visitor asks the bench.
    }
}

function init() {
    cacheDom();
    renderConnection();
    renderPartsList();
    bindEvents();
    setExploded(true);
    selectPart("cam");
    setupConnect();
}

init();
