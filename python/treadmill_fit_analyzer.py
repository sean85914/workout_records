from __future__ import annotations
from typing import Any
import os
from fitparse import FitFile
import pandas as pd
import matplotlib.pyplot as plt
from collections import defaultdict
import warnings


SPD_THRES = 1.0  # m/s -> 3.6 km/h


def message_values(message: Any) -> dict:
    """Return a plain dictionary of fields from a fitparse message."""
    return message.get_values()


def parse_treadmill_interval(fit_file, config):
    fit = FitFile(fit_file)
    activity = message_values(list(fit.get_messages("activity"))[0])
    offset = activity['local_timestamp'] - activity['timestamp']

    records = [message_values(m) for m in fit.get_messages("record")]
    df_records = pd.DataFrame(records)
    valid_columns = [c for c in df_records.columns if not c.startswith('unknown')]  # remove unknown columns
    df_records = df_records[valid_columns]
    df_records['timestamp'] = pd.to_datetime(df_records['timestamp']) + offset
    df_records['elapsed_time'] = (
        df_records['timestamp'] - df_records['timestamp'].iloc[0]
    ).dt.total_seconds()

    df_records['lap'] = len(config) + 1
    curr_row = 0
    lap_info = defaultdict(list)

    for lap_no, (key, value, workout_type) in enumerate(config, 1):
        column = {
            'time': 'elapsed_time',
            'distance': 'distance'
        }[key]
        lap_info[workout_type].append(lap_no)
        start_value = df_records.loc[curr_row, column]
        stop_value = start_value + value
        mask = (
            (df_records[column].between(start_value, stop_value)) &
            (df_records.index >= curr_row))
        if workout_type == 'train':
            # 訓練段最後可能速度為 0 但距離不足，導致休息段也被納入
            # 一開始轉換部分，也有可能還沒開始跑起來所以速度為 0
            # mask 為 True 部分，由後往前看，找『前一筆大於閾值』、『後一筆小於閾值』的切換點
            # 若該點存在，往後都設為 False
            sub = df_records[mask]
            prev_spd = sub['enhanced_speed'].shift(1)
            curr_spd = sub['enhanced_speed']

            trans_to_ge = (prev_spd >= SPD_THRES) & (curr_spd < SPD_THRES)
            matched_idx = sub.index[trans_to_ge]
            target_idx = matched_idx[-1] if len(matched_idx) > 0 else None
            if target_idx is not None:
                mask[target_idx:] = False
        df_records.loc[mask, 'lap'] = lap_no
        if len(df_records[df_records['lap'] == lap_no]) == 0:
            warnings.warn('Number of lap does not match!')
            break
        curr_row = df_records[df_records['lap'] == lap_no].iloc[-1].name

    changed_mask = df_records['lap'].ne(df_records['lap'].shift())
    changed_mask.loc[0] = False
    lap_change_stamps = df_records[changed_mask]['timestamp'].tolist()

    # Plot timestamp against heart rate
    min_hr = df_records['heart_rate'].min()
    fig, ax = plt.subplots(figsize=(12, 8))
    ax.plot(df_records['timestamp'], df_records['heart_rate'])
    for stamp in lap_change_stamps:
        ax.axvline(stamp, color='k', linestyle='--')
    for lap_no, (_, _, workout_type) in enumerate(config, 1):
        df_lap = df_records[df_records.lap == lap_no]
        ax.text(
            df_lap.timestamp.mean(), min_hr, workout_type,
            ha="center", va="center")
    plt.tight_layout()
    ax.set_xlabel('Time')
    ax.set_ylabel('Heart Rate')
    ax.set_title(df_records.loc[0, 'timestamp'].strftime('%Y-%m-%d'))

    if lap_info['train']:
        df_train = df_records[df_records.lap.isin(lap_info['train'])][['heart_rate', 'lap']]
        df_train_hr = (
            df_train.groupby("lap", as_index=False)["heart_rate"]
            .agg(hr_mean="mean", hr_max="max")
        )
        print(df_train_hr.to_string(index=False))
        print('-' * 40)

    if lap_info['rest']:
        df_rest = df_records[df_records.lap.isin(lap_info['rest'])][['heart_rate', 'lap']]
        df_rest_hr = (
            df_rest.groupby("lap", as_index=False)["heart_rate"]
            .agg(hr_max="max", hr_min="min", hr_first="first", hr_last="last")
        )
        df_rest_hr['hr_range'] = df_rest_hr['hr_max'] - df_rest_hr['hr_min']
        df_rest_hr['hr_drop'] = df_rest_hr['hr_first'] - df_rest_hr['hr_last']
        df_rest_hr.drop(columns=['hr_first', 'hr_last'], inplace=True)
        print(df_rest_hr.to_string(index=False))
        print('-' * 40)
    dir_name, base_name = os.path.split(fit_file)
    fit_name = os.path.splitext(base_name)[0]
    output_path = os.path.join(
        dir_name, f'{fit_name}-result.png',
    )
    fig.savefig(output_path)
    return df_records


if __name__ == '__main__':
    import re
    from pathlib import Path
    base_path = Path('/Users/sean/Downloads/treadmill_fit/')
    with open(base_path / 'setting.txt') as f:
        setting = f.read()
    for segment in setting.split('---'):
        day = re.search('([0-9]{8})', segment).group(1)
        config_str = re.search(r'(\[.*\])', segment, re.MULTILINE | re.DOTALL).group(1)
        config = eval(config_str)
        print(day)
        print()
        df = parse_treadmill_interval(
            str(next(base_path.glob(f'*_{day}.fit'))),
            config
        )
