import pandas as pd
from pathlib import Path

DATA_DIR = Path(__file__).parent / "data" / "historical"

train = pd.read_csv(DATA_DIR / "train_dataset.csv", parse_dates=["Date"])
validation = pd.read_csv(DATA_DIR / "validation_dataset.csv", parse_dates=["Date"])
test = pd.read_csv(DATA_DIR / "test_dataset.csv", parse_dates=["Date"])

datasets = {
    "Train": train,
    "Validation": validation,
    "Test": test
}

required_columns = [
    "Date",
    "ticker",
    "close",
    "daily_return",
    "historical_volatility",
    "forward_return_5d",
    "direction_label",
    "realized_volatility_5d",
    "high_risk_label"
]

for name, df in datasets.items():

    print(f"\n========== {name.upper()} ==========")

    missing_columns = [
        col for col in required_columns
        if col not in df.columns
    ]

    if missing_columns:
        print("Missing columns:", missing_columns)
        continue

    print("Rows:", len(df))
    print("Instruments:", df["ticker"].nunique())
    print("Missing values:")
    print(df[required_columns].isna().sum())

    print("Duplicate ticker-date rows:",
          df.duplicated(["ticker", "Date"]).sum())

    print("Date range:", df["Date"].min(), "to", df["Date"].max())

print("\nS0 data validation completed.")