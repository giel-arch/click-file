// Captures docs/click-file.png with Playwright.
//
// The app runs unchanged. The connect widget shows its signed-in state and the
// chat endpoint returns a fixture bench answer, so no API key is needed.
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = fileURLToPath(new URL("..", import.meta.url));
const port = Number(process.env.SCREENSHOT_PORT || 4177);
const baseUrl = `http://127.0.0.1:${port}/`;
const previewToken = "sk_screenshot_preview";
const fixture = {
    answer: "The spring sits around the refill. When the cam lets go, it pushes the refill back into the barrel so the tip retracts.",
    parts: ["spring", "cam"],
};

function startServer() {
    return new Promise((resolve, reject) => {
        const child = spawn(process.execPath, ["scripts/serve.mjs"], {
            cwd: root,
            env: { ...process.env, PORT: String(port) },
            stdio: ["ignore", "pipe", "inherit"],
        });
        const timer = setTimeout(() => {
            child.kill();
            reject(new Error("Static server did not start in time"));
        }, 10_000);
        child.stdout.on("data", (chunk) => {
            if (String(chunk).includes("preview")) {
                clearTimeout(timer);
                resolve(child);
            }
        });
        child.on("exit", (code) => {
            clearTimeout(timer);
            reject(new Error(`Static server exited early with code ${code}`));
        });
    });
}

const server = await startServer();
const launchOptions = {};
if (process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE) {
    launchOptions.executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
}
if (process.env.SCREENSHOT_NO_SANDBOX === "1") {
    launchOptions.chromiumSandbox = false;
    launchOptions.args = [
        "--no-sandbox",
        "--disable-dev-shm-usage",
        "--disable-gpu",
    ];
}
const browser = await chromium.launch(launchOptions);
const pageErrors = [];
let chatCalls = 0;

try {
    const context = await browser.newContext({
        viewport: { width: 1600, height: 900 },
        deviceScaleFactor: 1,
        colorScheme: "light",
    });
    const page = await context.newPage();
    page.on("pageerror", (error) => pageErrors.push(String(error)));
    page.on("console", (message) => {
        if (message.type() === "error") pageErrors.push(message.text());
    });

    await page.addInitScript(
        ({ token }) => {
            sessionStorage.setItem("polli::token", token);
        },
        { token: previewToken },
    );

    await page.route(
        "https://gen.pollinations.ai/v1/chat/completions",
        async (route) => {
            chatCalls += 1;
            const request = route.request();
            const body = request.postDataJSON();
            const auth = request.headers().authorization || "";
            const messages = Array.isArray(body.messages) ? body.messages : [];
            const valid =
                request.method() === "POST" &&
                auth === `Bearer ${previewToken}` &&
                body.model === "openai/gpt-5.4-nano" &&
                body.response_format?.type === "json_object" &&
                messages.length === 2 &&
                messages[0].role === "system" &&
                /Verified parts:/.test(messages[0].content) &&
                messages[1].role === "user" &&
                /What retracts the tip\?/.test(messages[1].content);
            if (!valid) {
                await route.fulfill({
                    status: 400,
                    contentType: "application/json",
                    body: JSON.stringify({
                        error: { message: "Bad fixture request" },
                    }),
                });
                return;
            }
            await route.fulfill({
                status: 200,
                contentType: "application/json",
                body: JSON.stringify({
                    id: "chatcmpl_screenshot_preview",
                    object: "chat.completion",
                    model: "openai/gpt-5.4-nano",
                    choices: [
                        {
                            index: 0,
                            message: {
                                role: "assistant",
                                content: JSON.stringify(fixture),
                            },
                            finish_reason: "stop",
                        },
                    ],
                }),
            });
        },
    );

    await page.route(
        "https://enter.pollinations.ai/api/account/**",
        async (route) => {
            const pathname = new URL(route.request().url()).pathname;
            let payload = {};
            if (pathname.endsWith("/profile")) {
                payload = {
                    name: "giel-arch",
                    githubUsername: "giel-arch",
                    image: null,
                };
            } else if (pathname.endsWith("/key")) {
                payload = {
                    id: "key_screenshot_preview",
                    pollenBudget: 1,
                    permissions: { models: ["openai/gpt-5.4-nano"] },
                };
            } else if (pathname.endsWith("/balance")) {
                payload = { accountBalance: { paid: 0, tier: 0.33 } };
            }
            await route.fulfill({
                status: 200,
                contentType: "application/json",
                body: JSON.stringify(payload),
            });
        },
    );

    await page.goto(baseUrl, { waitUntil: "networkidle" });
    await page.waitForFunction(
        (token) => document.querySelector("polli-connect")?.apiKey === token,
        previewToken,
        { timeout: 20_000 },
    );
    await page.locator(".chip", { hasText: "What retracts the tip?" }).click();
    await page.click("#ask-button");
    await page.waitForSelector("#ask-answer:not([hidden])", {
        timeout: 15_000,
    });
    await page.click(".cite-button");
    await page.waitForFunction(
        () => document.getElementById("detail-name")?.textContent === "Spring",
        null,
        { timeout: 5_000 },
    );
    await page.evaluate(() => {
        const panel = document.querySelector(".parts-panel");
        window.scrollTo({
            top: panel.getBoundingClientRect().top + window.scrollY - 84,
            behavior: "instant",
        });
    });
    await page.waitForTimeout(700);
    await mkdir(new URL("../docs/", import.meta.url), { recursive: true });
    await page.screenshot({
        path: fileURLToPath(new URL("../docs/click-file.png", import.meta.url)),
        type: "png",
    });

    console.log("Chat calls:", chatCalls);
    if (chatCalls !== 1)
        throw new Error(`Expected 1 chat call, got ${chatCalls}`);
    if (pageErrors.length > 0)
        throw new Error(`Page errors:\n${pageErrors.join("\n")}`);
} finally {
    await browser.close();
    server.kill();
}
