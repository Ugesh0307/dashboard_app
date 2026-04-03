import pandas as pd
from .common_utils import REQUIRED_COLUMNS

def sanitize_col(name):
    s = str(name).strip()
    return " ".join(s.split())

def df_ensure_required(df):
    for col in REQUIRED_COLUMNS:
        if col not in df.columns:
            df[col] = ""
        df[col] = df[col].astype("string")
    return df