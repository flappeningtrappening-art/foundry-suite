const BASE_URL = (process.env.GENKIT_SERVER_URL || "http://localhost:3101").replace(/\/+$/, "");

async function runFlow(flowName, input) {
    const response = await fetch(`${BASE_URL}/api/runAction`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            key: `/flow/${flowName}`,
            input,
        }),
    });

    const raw = await response.text();
    let body = null;
    try {
        body = raw ? JSON.parse(raw) : null;
    } catch {
        // Keep body as null and report the raw text below.
    }

    if (!response.ok) {
        const message = body?.error?.message || body?.message || raw || response.statusText;
        throw new Error(`HTTP ${response.status}: ${message}`);
    }
    if (body?.error) {
        throw new Error(`Genkit Flow Error: ${body.error.message || JSON.stringify(body.error)}`);
    }
    if (!body || !("result" in body)) {
        throw new Error(`Genkit Flow Error: invalid response: ${raw.slice(0, 300)}`);
    }
    return body.result;
}

async function testThreadGenerator() {
    console.log("\n--- [TEST: FOUNDRY X (Thread Generator)] ---");
    try {
        const result = await runFlow("threadGeneratorFlow", {
            topic: "The impact of AI on the local real estate market in New Mexico",
            styleSamples: [
                "Listen, if you're not looking at the data, you're flying blind. 🧵",
                "Here is the cold, hard truth about what's coming next. 👇"
            ]
        });
        console.log("THREAD RESULT:");
        console.log(JSON.stringify(result, null, 2));
    } catch (error) {
        console.error("Thread Generator Failed:", error.message);
    }
}

async function testColdEmailOutreach() {
    console.log("\n--- [TEST: FOUNDRY OUTREACH (Cold Email)] ---");
    try {
        const result = await runFlow("coldEmailFlow", {
            recipientInfo: "CEO of a major New Mexico construction firm",
            myProduct: "SPECTRE Document Audit Suite",
            valueProp: "Automated detection of property discrepancies that saves millions in litigation",
            cta: "Book a 15-min demo",
            tone: "Aggressive yet professional",
            caseId: "00000000-0000-0000-0000-000000000000"
        });
        console.log("EMAIL RESULT:");
        console.log(JSON.stringify(result, null, 2));
    } catch (error) {
        console.error("Cold Email Failed:", error.message);
    }
}

async function runTests() {
    await testThreadGenerator();
    await testColdEmailOutreach();
}

runTests();
