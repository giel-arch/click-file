import assert from "node:assert/strict";
import test from "node:test";
import {
    BENCH_SYSTEM_PROMPT,
    buildBenchPrompt,
    cleanQuestion,
    extractAssistantContent,
    getPart,
    looksLikePlainNotice,
    PART_IDS,
    PARTS,
    parseBenchAnswer,
    partsLabel,
    summaryForPrompt,
} from "../pen-logic.js";

test("the teardown has seven distinct, fully described parts", () => {
    assert.equal(PARTS.length, 7);
    assert.equal(new Set(PART_IDS).size, 7);
    for (const part of PARTS) {
        assert.ok(part.id);
        assert.ok(part.name);
        assert.ok(part.short);
        assert.ok(part.zone);
        assert.ok(part.role.length > 30);
        assert.ok(part.ifMissing.length > 15);
        assert.ok(part.fact.length > 15);
    }
    assert.equal(getPart("cam")?.name, "Cam rotor (thrust device)");
    assert.equal(getPart("nope"), null);
});

test("the verified parts summary includes every part id and fact", () => {
    const summary = summaryForPrompt();
    for (const part of PARTS) {
        assert.ok(summary.includes(part.id));
        assert.ok(summary.includes(part.fact));
    }
    assert.match(BENCH_SYSTEM_PROMPT, /Never invent parts/);
    assert.match(BENCH_SYSTEM_PROMPT, /Verified parts:/);
});

test("cleanQuestion and buildBenchPrompt trim and limit the question", () => {
    assert.equal(
        cleanQuestion("  Why   does\nit click?  "),
        "Why does it click?",
    );
    assert.match(
        buildBenchPrompt("What retracts the tip?"),
        /"""What retracts the tip\?"""/,
    );
    assert.throws(() => buildBenchPrompt("   "), /Ask a question/);
    assert.throws(() => buildBenchPrompt("x".repeat(181)), /180 characters/);
});

test("extractAssistantContent handles string and multipart content", () => {
    assert.equal(
        extractAssistantContent({ choices: [{ message: { content: "hi" } }] }),
        "hi",
    );
    assert.equal(
        extractAssistantContent({
            choices: [
                { message: { content: [{ text: "hi " }, { text: "there" }] } },
            ],
        }),
        "hi there",
    );
    assert.equal(extractAssistantContent(undefined), "");
});

test("parseBenchAnswer returns the answer and filters part citations", () => {
    const parsed = parseBenchAnswer(
        JSON.stringify({
            answer: "The spring pushes the refill back when the cam lets go.",
            parts: ["spring", "cam", "spring", "invented"],
        }),
    );
    assert.match(parsed.answer, /spring/);
    assert.deepEqual(parsed.parts, ["spring", "cam"]);
});

test("parseBenchAnswer accepts fenced JSON and rejects bad shapes", () => {
    const fenced = `\`\`\`json\n${JSON.stringify({
        answer: "The cam locks the refill out.",
        parts: ["cam"],
    })}\n\`\`\``;
    assert.equal(
        parseBenchAnswer(fenced).answer,
        "The cam locks the refill out.",
    );
    assert.deepEqual(
        parseBenchAnswer(JSON.stringify({ answer: "ok" })).parts,
        [],
    );
    assert.throws(
        () => parseBenchAnswer(JSON.stringify({ answer: "" })),
        /missing answer/,
    );
    assert.throws(() => parseBenchAnswer("[]"), /not an object/);
    assert.throws(() => parseBenchAnswer(""), /empty response/);
});

test("plain notice detection catches balance messages", () => {
    assert.equal(
        looksLikePlainNotice("Your Quest balance is empty. Top up."),
        true,
    );
    assert.equal(looksLikePlainNotice("The cam rotates one notch."), false);
});

test("partsLabel pluralizes correctly", () => {
    assert.equal(partsLabel(1), "1 part exposed");
    assert.equal(partsLabel(7), "7 parts exposed");
});
