import os
import pandas as pd
import json
from .df_utils import sanitize_col, df_ensure_required

BASE_PATH = os.path.join(os.path.dirname(os.path.dirname(__file__)), "data")

def data_paths():
    return {
        'staging': os.path.join(BASE_PATH, 'staging.csv'),
        'live': os.path.join(BASE_PATH, 'live.csv'),
        'meta': os.path.join(BASE_PATH, 'meta.json')
    }

def load_csv(path):
    if not os.path.exists(path):
        return pd.DataFrame()
    try:
        return pd.read_csv(path)
    except UnicodeDecodeError:
        return pd.read_csv(path, encoding="latin-1")

def df_save(df, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    df.to_csv(path, index=False)

def df_load_all():
    paths = data_paths()
    dfs = {}

    for key in ["staging", "live"]:
        if os.path.exists(paths[key]):
            df = load_csv(paths[key])
            df.columns = [sanitize_col(c) for c in df.columns]
            df = df_ensure_required(df)
            dfs[key] = df
        else:
            dfs[key] = pd.DataFrame()

    return dfs["staging"], dfs["live"]