from __future__ import annotations
import pandas as pd
import numpy as np
from fitparse import FitFile
import matplotlib.pyplot as plt
from utils import message_values, get_offset, remove_unknown_columns, format_pace


def analyze(fit_file, threshold=1.0):
    fit = FitFile(fit_file)
    offset = get_offset(message_values(next(fit.get_messages("activity"))))

    records = [message_values(m) for m in fit.get_messages("record")]
    laps = [message_values(m) for m in fit.get_messages("lap")]
    df_records = remove_unknown_columns(pd.DataFrame(records))
    df_laps = remove_unknown_columns(pd.DataFrame(laps))

    df_records.timestamp = pd.to_datetime(df_records.timestamp) + offset
    df_laps.timestamp = pd.to_datetime(df_laps.timestamp) + offset
    df_laps.start_time = pd.to_datetime(df_laps.start_time) + offset

    df_laps["lap"] = range(1, len(df_laps) + 1)
    # 依據每一筆紀錄的時間戳，以及每一圈的開始時間，去標記這筆紀錄是第幾圈
    df_records = pd.merge_asof(
        df_records,
        df_laps[["start_time", "lap"]],
        left_on="timestamp",
        right_on="start_time",
        direction="backward",
    )

    # 加入當前紀錄到下一筆的時間差
    df_records["duration"] = (
        df_records["timestamp"].shift(-1) - df_records["timestamp"]
    ).dt.total_seconds()

    # 依據速度閾值，判斷當下在跑或是休息
    df_records["phase"] = np.where(
        df_records["enhanced_speed"] >= threshold,
        "running",
        "recovery",
    )

    # 計算每一筆紀錄的距離差
    df_records["distance_diff"] = (
        df_records.groupby("lap")["distance"].diff()
    )

    # 只保留跑步期間的距離增量
    df_records["running_distance"] = (
        df_records["distance_diff"]
        .where(df_records["phase"] == "running", 0)
    )

    # 各組跑步距離
    df_running_distance = (
        df_records.groupby("lap")["running_distance"]
        .sum()
    )

    result = (
        df_records.groupby(["lap", "phase"])["duration"]
        .sum()
        .unstack(fill_value=0)
    )
    result["running_distance"] = df_running_distance

    df = pd.merge(
        left=result,
        right=df_laps[["avg_heart_rate", "max_heart_rate", "lap"]],
        on="lap")

    df["pace"] = (df["running"] / df["running_distance"] * 1000 / 60).map(format_pace)

    # Draw
    fig, ax = plt.subplots(figsize=(12, 8))

    ax.plot(df_records.timestamp, df_records.heart_rate, "r", label="Heart Rate")
    ax2 = ax.twinx()
    ax2.plot(df_records.timestamp, df_records.enhanced_speed, "--", label="Speed")
    phase = df_records["phase"].map({"running": 1, "recovery": 0})
    ax2.plot(df_records.timestamp, phase, "*", label="Phase")

    lines1, labels1 = ax.get_legend_handles_labels()
    lines2, labels2 = ax2.get_legend_handles_labels()

    ax.legend(
        lines1 + lines2,
        labels1 + labels2,
    )

    min_hr = df_records['heart_rate'].min()
    for st in df_laps.start_time:
        ax.axvline(st, 0, 1, color="k", linestyle="--")

    for lap in range(1, len(df_laps) + 1):
        _df = df_records[df_records["lap"] == lap]
        if len(_df) < 10:
            continue
        ax.text(
            _df.timestamp.mean(), min_hr, lap,
            ha="center", va="center")

    ax.set_ylabel("Heart Rate (BPM)")
    ax2.set_ylabel("Speed (m/s)")
    ax.set_title(df_records.loc[0, 'timestamp'].strftime('%Y-%m-%d'))

    return df, fig


if __name__ == "__main__":
    from pathlib import Path
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument("input_fit", type=str, help="Input FIT file path")
    parser.add_argument(
        "--velocity_threshold",
        default=1.0, help="Velocity threshold to consider as rest, defaults to 1.0 (m/s).")
    args = parser.parse_args()
    df, fig = analyze(args.input_fit, args.velocity_threshold)
    print(df.to_string(index=False))
    plt.show()
    fp = Path(args.input_fit)
    fp = fp.with_suffix(".png")
    fig.savefig(fp)
