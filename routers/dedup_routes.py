from flask import Blueprint, jsonify
import pandas as pd

from helpers.common_utils import STAGING_DF, lock
from helpers.df_utils import sanitize_col
from helpers.file_utils import df_save, data_paths
from helpers.meta_utils import meta_read, meta_write

dedup_bp = Blueprint("dedup", __name__)

def norm_key(v):
    if pd.isna(v):
        return ""
    s = str(v).strip().lower()
    return " ".join(s.split())


@dedup_bp.post("/api/deduplicate")
def api_deduplicate():
    global STAGING_DF

    with lock:
        if STAGING_DF is None or STAGING_DF.empty:
            return jsonify({'message': 'No staging data to deduplicate'}), 400

        df = STAGING_DF.copy()

    # Detect Emp ID column
    emp_col = None
    for c in df.columns:
        if sanitize_col(c).lower() in ['emp id', 'empid', 'employee id', 'id']:
            emp_col = c
            break

    # Detect AM Name column
    am_col = None
    for c in df.columns:
        if sanitize_col(c).lower() in ['am name', 'am', 'am manager', 'am_name']:
            am_col = c
            break

    # Fallbacks
    if emp_col is None:
        emp_col = 'Emp Id'
        df[emp_col] = ""

    if am_col is None:
        am_col = 'AM Name'
        df[am_col] = ""

    # Prepare keys
    df['_emp_key'] = df[emp_col].apply(norm_key)
    df['_am_key'] = df[am_col].apply(norm_key)

    # Init meta progress
    meta = meta_read()
    meta["dedup_total"] = len(df)
    meta["dedup_scanned"] = 0
    meta["dedup_removed"] = 0
    meta["dedup_done"] = False
    meta_write(meta)

    out_rows = []
    removed = 0

    # Group by Emp ID key
    for emp, group in df.groupby("_emp_key", sort=False):
        
        non_empty = group[group["_am_key"] != ""]
        empty = group[group["_am_key"] == ""]

        # 3B: empty + non-empty
        if len(non_empty) > 0 and len(empty) > 0:
            kept = non_empty.drop_duplicates(subset=['_am_key'], keep='first')
            removed += len(group) - len(kept)

        # 3A: all empty → keep 1
        elif len(non_empty) == 0 and len(empty) > 1:
            kept = empty.iloc[[0]]
            removed += len(empty) - 1

        # Normal cases (unique AM)
        else:
            kept = group.drop_duplicates(subset=['_am_key'], keep='first')
            removed += len(group) - len(kept)

        out_rows.append(kept)

        # update progress
        m = meta_read()
        m["dedup_scanned"] += len(group)
        m["dedup_removed"] = removed
        meta_write(m)

    # Final result
    result = pd.concat(out_rows, ignore_index=True)
    result.drop(columns=['_emp_key', '_am_key'], inplace=True)

    with lock:
        STAGING_DF = result
        df_save(result, data_paths()["staging"])

    # Mark complete
    meta = meta_read()
    meta["dedup_done"] = True
    meta["last_dedup_removed"] = removed
    meta_write(meta)

    return jsonify({
        "removed": removed,
        "remaining": len(result),
        "logic": "Emp Id + AM Name with empty-AM special rules"
    })