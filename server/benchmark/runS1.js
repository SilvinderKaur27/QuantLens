const fs = require("fs");
const path = require("path");
const { parse } = require("csv-parse/sync");
const { askBenchmarkAI } = require("../ai");

// Load environment variables from server/.env
require("dotenv").config({
    path: path.join(__dirname, "..", ".env")
});

// ============================================================
// PATHS
// ============================================================

const DATA_DIR = path.join(
    __dirname,
    "..",
    "..",
    "analytics",
    "data",
    "historical"
);

const TRAIN_FILE = path.join(DATA_DIR, "train_dataset.csv");
const VALIDATION_FILE = path.join(DATA_DIR, "validation_dataset.csv");
const CLOSE_FILE = path.join(DATA_DIR, "combined_close_prices.csv");

const OUTPUT_DIR = path.join(__dirname, "results");
const OUTPUT_FILE = path.join(
    OUTPUT_DIR,
    "s1_validation_predictions.csv"
);

const DELAY_MS = 1200;
const MAX_OBSERVATIONS = 20;

// ============================================================
// CSV FUNCTIONS
// ============================================================

function readCSV(filePath) {
    if (!fs.existsSync(filePath)) {
        throw new Error(`File not found: ${filePath}`);
    }

    const content = fs.readFileSync(filePath, "utf8");

    return parse(content, {
        columns: true,
        skip_empty_lines: true,
        cast: true
    });
}

function writeCSV(filePath, rows) {
    if (rows.length === 0) return;

    const headers = Object.keys(rows[0]);

    const escapeCSV = value => {
        if (value === null || value === undefined) return "";

        const text = String(value);

        if (/[",\n\r]/.test(text)) {
            return `"${text.replace(/"/g, '""')}"`;
        }

        return text;
    };

    const lines = [
        headers.map(escapeCSV).join(","),
        ...rows.map(row =>
            headers.map(header => escapeCSV(row[header])).join(",")
        )
    ];

    fs.writeFileSync(filePath, lines.join("\n"), "utf8");
}

// ============================================================
// MOMENTUM CALCULATION
// ============================================================

function calculateMomentum(closeRows, ticker, date) {
    const tickerRows = closeRows
        .filter(row => row[ticker] !== null && row[ticker] !== "")
        .sort((a, b) => new Date(a.Date) - new Date(b.Date));

    const index = tickerRows.findIndex(row => row.Date === date);

    if (index < 5) {
        throw new Error(
            `Insufficient price history for ${ticker} on ${date}`
        );
    }

    const currentPrice = Number(tickerRows[index][ticker]);
    const previousPrice = Number(tickerRows[index - 5][ticker]);

    if (
        !Number.isFinite(currentPrice) ||
        !Number.isFinite(previousPrice) ||
        previousPrice === 0
    ) {
        throw new Error(`Invalid prices for ${ticker} on ${date}`);
    }

    return currentPrice / previousPrice - 1;
}

// ============================================================
// TRAINING VOLATILITY THRESHOLDS
// ============================================================

function calculateTrainingThreshold(trainRows) {
    const grouped = {};

    for (const row of trainRows) {
        if (!grouped[row.ticker]) {
            grouped[row.ticker] = [];
        }

        grouped[row.ticker].push(
            Number(row.historical_volatility)
        );
    }

    const thresholds = {};

    for (const [ticker, values] of Object.entries(grouped)) {
        const sorted = values
            .filter(Number.isFinite)
            .sort((a, b) => a - b);

        if (sorted.length === 0) {
            throw new Error(
                `No valid volatility values for ${ticker}`
            );
        }

        const position = 0.75 * (sorted.length - 1);
        const lower = Math.floor(position);
        const upper = Math.ceil(position);
        const fraction = position - lower;

        thresholds[ticker] =
            sorted[lower] * (1 - fraction) +
            sorted[upper] * fraction;
    }

    return thresholds;
}

// ============================================================
// DELAY
// ============================================================

function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

// ============================================================
// MAIN S1 BENCHMARK
// ============================================================

async function main() {
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });

    console.log("Loading research datasets...");

    const trainRows = readCSV(TRAIN_FILE);
    const validationRows = readCSV(VALIDATION_FILE);
    const closeRows = readCSV(CLOSE_FILE);

    const thresholds = calculateTrainingThreshold(trainRows);

    console.log(`Training observations: ${trainRows.length}`);
    console.log(`Validation observations: ${validationRows.length}`);

    const existingResults = fs.existsSync(OUTPUT_FILE)
        ? readCSV(OUTPUT_FILE)
        : [];

    const completed = new Set(
        existingResults.map(row => `${row.ticker}_${row.Date}`)
    );

    const results = [...existingResults];

    let successCount = 0;
    let failureCount = 0;

    const totalToProcess = Math.min(
        MAX_OBSERVATIONS,
        validationRows.length
    );

    for (let i = 0; i < totalToProcess; i++) {
        const row = validationRows[i];

        const key = `${row.ticker}_${row.Date}`;

        if (completed.has(key)) {
            console.log(`[${i + 1}/${totalToProcess}] Already processed: ${key}`);
            continue;
        }

        try {
            const momentum = calculateMomentum(
                closeRows,
                row.ticker,
                row.Date
            );

            const threshold = thresholds[row.ticker];

            if (!Number.isFinite(threshold)) {
                throw new Error(
                    `Missing training threshold for ${row.ticker}`
                );
            }

            // Only decision-time features are sent to Gemini.
            // Future outcomes and actual labels are excluded.

            const features = {
                ticker: row.ticker,
                momentum_5d: momentum,
                historical_volatility: Number(
                    row.historical_volatility
                ),
                historical_volatility_threshold: threshold
            };

            const prediction = await askBenchmarkAI(features);

            results.push({
                Date: row.Date,
                ticker: row.ticker,
                predicted_direction: prediction.direction,
                bullish_probability:
                    prediction.direction_probabilities.Bullish,
                bearish_probability:
                    prediction.direction_probabilities.Bearish,
                neutral_probability:
                    prediction.direction_probabilities.Neutral,
                high_risk_probability:
                    prediction.high_risk_probability,
                reasoning: prediction.reasoning,
                actual_direction: row.direction_label,
                actual_high_risk: row.high_risk_label,
                status: "success",
                error: ""
            });

            successCount++;

            console.log(
                `[${i + 1}/${totalToProcess}] ` +
                `${row.ticker} ${row.Date}: ${prediction.direction}`
            );

        } catch (error) {
            failureCount++;

            results.push({
                Date: row.Date,
                ticker: row.ticker,
                predicted_direction: "",
                bullish_probability: "",
                bearish_probability: "",
                neutral_probability: "",
                high_risk_probability: "",
                reasoning: "",
                actual_direction: row.direction_label,
                actual_high_risk: row.high_risk_label,
                status: "failed",
                error: error.message
            });

            console.error(
                `[${i + 1}/${totalToProcess}] ` +
                `${row.ticker} ${row.Date}: ${error.message}`
            );
        }

        // Save after every observation.
        writeCSV(OUTPUT_FILE, results);

        await sleep(DELAY_MS);
    }

    console.log("\n================================");
    console.log("S1 VALIDATION RUN FINISHED");
    console.log("================================");

    console.log(`Successful calls this run: ${successCount}`);
    console.log(`Failed calls this run: ${failureCount}`);
    console.log(`Total saved records: ${results.length}`);
    console.log(`Output: ${OUTPUT_FILE}`);
}

main().catch(error => {
    console.error("S1 benchmark failed:", error);
    process.exit(1);
});