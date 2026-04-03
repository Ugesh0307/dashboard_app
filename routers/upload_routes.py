from flask import Blueprint, request, jsonify
import pandas as pd
import io

from helpers.common_utils import STAGING_DF, lock
from helpers.file_utils import df_save, data_paths
from helpers.df_utils import sanitize_col, df_ensure_required
from helpers.meta_utils import meta_read, meta_write

upload_bp = Blueprint("upload", __name__)

@upload_bp.post("/api/upload")
def api_upload():
    global STAGING_DF

    file = request.files.get("file")
    if not file:
        return jsonify({"message": "No file provided"}), 400

    data = file.read()
    fname = file.filename.lower()

    try:
        if fname.endswith((".xlsx", ".xls")):
            df = pd.read_excel(io.BytesIO(data), engine="openpyxl")
        else:
            df = pd.read_csv(io.BytesIO(data), encoding="latin-1")
    except Exception as e:
        return jsonify({"message": str(e)}), 400

    df.columns = [sanitize_col(c) for c in df.columns]
    df = df_ensure_required(df)

    with lock:
        STAGING_DF = df.copy()
        df_save(df, data_paths()["staging"])

    meta = meta_read()
    meta["last_dedup_removed"] = 0
    meta["published_display"] = 0
    meta_write(meta)

    return jsonify({"message": "Uploaded", "rows": len(df)})
