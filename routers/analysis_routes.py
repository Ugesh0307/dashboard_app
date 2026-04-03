from flask import Blueprint, request, jsonify
from helpers.common_utils import LIVE_DF, STAGING_DF, lock
from helpers.meta_utils import meta_read
from helpers.df_utils import sanitize_col, REQUIRED_COLUMNS

analysis_bp = Blueprint("analysis", __name__)


@analysis_bp.get("/api/columns")
def api_columns():
    scope = request.args.get("scope", "live")
    df = LIVE_DF if scope == "live" else STAGING_DF

    with lock:
        if df is None or df.empty:
            cols = []
        else:
            cols = list(df.columns)

    # ensure required fields
    for c in REQUIRED_COLUMNS:
        if c not in cols:
            cols.append(c)

    return jsonify(cols)


@analysis_bp.get("/api/stats")
def api_stats():
    scope = request.args.get("scope", "live")
    df = LIVE_DF if scope == "live" else STAGING_DF

    with lock:
        rows = 0 if df is None else len(df)

    return jsonify({"rows": rows})


@analysis_bp.get("/api/analysis_kpi")
def api_analysis_kpi():
    meta = meta_read()
    with lock:
        staging_rows = 0 if STAGING_DF is None else len(STAGING_DF)

    return jsonify({
        "staging_rows": staging_rows,
        "dedup_removed": meta.get("last_dedup_removed", 0),
        "published_display": meta.get("published_display", 0)
    })


@analysis_bp.get("/api/dedup_progress")
def api_dedup_progress():
    meta = meta_read()
    return jsonify({
        "total": meta.get("dedup_total", 0),
        "scanned": meta.get("dedup_scanned", 0),
        "removed": meta.get("dedup_removed", 0),
        "done": meta.get("dedup_done", False)
    })