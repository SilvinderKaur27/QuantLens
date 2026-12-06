require("dotenv").config({
    path: require("path").join(__dirname,"..", ".env")
});

const { askBenchmarkAI } = require("../ai");

async function main() {
    const features = {
        ticker: "RELIANCE_NS",
        momentum_5d: 0.014,
        historical_volatility: 0.22,
        historical_volatility_threshold: 0.25
    };

    console.log("Sending test features to Gemini...");

    const result = await askBenchmarkAI(features);

    console.log("\nGemini response:");
    console.log(JSON.stringify(result, null, 2));
}

main().catch(error => {
    console.error("Test failed:", error.message);
    process.exit(1);
});