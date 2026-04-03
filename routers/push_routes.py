from flask import Blueprint, jsonify
from helpers.common_utils import STAGING_DF, LIVE_DF, lock
from helpers.file_utils import df_save, data_paths
from helpers.meta_utils import meta_read, meta_write

push_bp = Blueprint("push", __name__)


@push_bp.post("/api/push")
def api_push():
    global LIVE_DF

    with lock:
        if STAGING_DF is None or STAGING_DF.empty:
            return jsonify({"message": "No staging data to publish"}), 400
        
        LIVE_DF = STAGING_DF.copy()
        df_save(LIVE_DF, data_paths()["live"])

    meta = meta_read()
    meta["published_display"] = 0
    meta["last_dedup_removed"] = 0
    meta_write(meta)

    return jsonify({
        "published_rows": len(LIVE_DF)
    })