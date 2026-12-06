from pathlib import Path

import pandas as pd
from sklearn.metrics import (
    accuracy_score,
    f1_score,
    classification_report,
    confusion_matrix,
    precision_score,
    recall_score
)

DATA_DIR = Path(__file__).parent / "data" / "historical"

# ----------------------------------------
# 1. Load datasets
# ----------------------------------------

train = pd.read_csv(
    DATA_DIR / "train_dataset.csv",
    parse_dates=["Date"]
)

test = pd.read_csv(
    DATA_DIR / "test_dataset.csv",
    parse_dates=["Date"]
)

prices = pd.read_csv(
    DATA_DIR / "combined_close_prices.csv",
    index_col="Date",
    parse_dates=True
)

# ----------------------------------------
# 2. Calculate trailing 5-session momentum
# ----------------------------------------

momentum = prices.pct_change(periods=5, fill_method=None)

momentum = momentum.stack().reset_index()

momentum.columns = ["Date", "ticker", "momentum_5d"]

# ----------------------------------------
# 3. Attach momentum to test observations
# ----------------------------------------

test = test.merge(
    momentum,
    on=["Date", "ticker"],
    how="left",
    validate="one_to_one"
)

if test["momentum_5d"].isna().any():
    raise ValueError("Missing momentum features in test dataset.")

# ----------------------------------------
# 4. Predict direction
# ----------------------------------------

def predict_direction(momentum_value):

    if momentum_value > 0.01:
        return "Bullish"

    elif momentum_value < -0.01:
        return "Bearish"

    return "Neutral"


test["predicted_direction"] = (
    test["momentum_5d"].apply(predict_direction)
)

# ----------------------------------------
# 5. Calculate risk thresholds from training data
# ----------------------------------------

risk_thresholds = (
    train.groupby("ticker")["historical_volatility"]
    .quantile(0.75)
)

test["risk_threshold"] = test["ticker"].map(risk_thresholds)

if test["risk_threshold"].isna().any():
    raise ValueError("Missing training risk thresholds.")

# ----------------------------------------
# 6. Predict high risk
# ----------------------------------------

test["predicted_high_risk"] = (
    test["historical_volatility"] >
    test["risk_threshold"]
).astype(int)

# ----------------------------------------
# 7. Evaluate direction predictions
# ----------------------------------------

print("\n===================================")
print("S0: QUANTITATIVE-ONLY BASELINE")
print("===================================")

print("\nDIRECTION EVALUATION")

actual_direction = test["direction_label"]
predicted_direction = test["predicted_direction"]

print(
    "Accuracy:",
    accuracy_score(actual_direction, predicted_direction)
)

print(
    "Macro F1:",
    f1_score(
        actual_direction,
        predicted_direction,
        average="macro"
    )
)

print("\nClassification Report:")

print(
    classification_report(
        actual_direction,
        predicted_direction,
        zero_division=0
    )
)

print("\nConfusion Matrix:")

print(
    confusion_matrix(
        actual_direction,
        predicted_direction,
        labels=["Bearish", "Neutral", "Bullish"]
    )
)

# ----------------------------------------
# 8. Evaluate high-risk predictions
# ----------------------------------------

print("\nHIGH-RISK EVALUATION")

actual_risk = test["high_risk_label"].astype(int)

predicted_risk = test["predicted_high_risk"]

print(
    "Precision:",
    precision_score(
        actual_risk,
        predicted_risk,
        zero_division=0
    )
)

print(
    "Recall:",
    recall_score(
        actual_risk,
        predicted_risk,
        zero_division=0
    )
)

print(
    "F1:",
    f1_score(
        actual_risk,
        predicted_risk,
        zero_division=0
    )
)

print("\nConfusion Matrix:")

print(confusion_matrix(actual_risk, predicted_risk))

# ----------------------------------------
# 9. Save predictions
# ----------------------------------------

output_file = DATA_DIR / "s0_predictions.csv"

test.to_csv(output_file, index=False)

print("\n===================================")
print("S0 EVALUATION COMPLETED")
print("===================================")

print("\nTest observations:", len(test))

print("Instruments:", test["ticker"].nunique())

print("\nPredictions saved to:")
print(output_file)