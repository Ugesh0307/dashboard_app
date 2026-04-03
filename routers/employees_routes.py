from flask import Blueprint, request, jsonify
import pandas as pd

from helpers.common_utils import LIVE_DF, lock
from helpers.df_utils import sanitize_col, df_ensure_required
from helpers.common_utils import REQUIRED_COLUMNS

employees_bp = Blueprint("employees", __name__)


@employees_bp.get("/api/employees_ss")
def api_employees_ss():
    try:
        draw = int(request.args.get("draw", 1))
        start = int(request.args.get("start", 0))
        length = int(request.args.get("length", 10))

        skills_q = (request.args.get("skills") or "").strip().lower()
        exp_min = (request.args.get("exp_min") or "").strip()
        location = (request.args.get("location") or "").strip().lower()
        preset_status = (request.args.get("preset_status") or "").strip().lower()

        with lock:
            df = LIVE_DF.copy() if LIVE_DF is not None else pd.DataFrame()

        if df.empty:
            return jsonify({
                "draw": draw,
                "recordsTotal": 0,
                "recordsFiltered": 0,
                "data": []
            })

        df = df_ensure_required(df)

        # Identify column candidates
        def find_col(cands):
            for c in df.columns:
                if sanitize_col(c).lower() in [x.lower() for x in cands]:
                    return c
            return None

        emp_col = find_col(["Emp Id", "EmpID", "Employee Id", "Id"]) or "Emp Id"
        name_col = find_col(["Name", "Emp Name", "Employee Name"]) or "Name"
        am_col = find_col(["AM Name", "AM", "AM Manager", "AM_Name"]) or "AM Name"
        skill_col = find_col(["Skillset", "Skills", "Primary Skill"])
        exp_col = find_col(["TCS Exp", "Experience", "Exp"])
        loc_col = find_col(["Location", "Base Location"])
        status_col = "Status"

        work = df.copy()

        # Skills filter
        if skills_q and skill_col:
            for tok in skills_q.split(","):
                tok = tok.strip()
                if tok:
                    work = work[work[skill_col].astype(str).str.lower().str.contains(tok)]

        # Experience filter
        def to_float(x):
            try: return float(str(x).strip())
            except: return None

        if exp_min and exp_col:
            mn = to_float(exp_min)
            if mn is not None:
                work = work[work[exp_col].apply(to_float).fillna(-1) >= mn]

        # Location filter
        if location and loc_col:
            work = work[work[loc_col].astype(str).str.lower() == location]

        # Status filter
        if preset_status:
            work = work[work[status_col].astype(str).str.lower() == preset_status]

        # Sorting
        order_col_idx = request.args.get("order[0][column]")
        order_dir = request.args.get("order[0][dir]", "asc")

        if order_col_idx is not None:
            try:
                idx = int(order_col_idx)
                col_param = f"columns[{idx}][data]"
                order_col_name = request.args.get(col_param)

                if order_col_name in work.columns:
                    work = work.sort_values(
                        by=order_col_name,
                        ascending=(order_dir == "asc"),
                        kind="stable"
                    )
            except:
                pass

        # Paging
        if length != -1:
            page = work.iloc[start:start + length]
        else:
            page = work

        page = page.where(pd.notnull(page), "")

        # Row formatter
        def rec(row):
            d = {k: ('' if pd.isna(v) else v) for k, v in row.items()}
            d["_key_emp"] = str(row.get(emp_col, ""))
            d["_key_name"] = str(row.get(name_col, ""))
            d["_key_am"] = str(row.get(am_col, ""))
            for col in REQUIRED_COLUMNS:
                if col not in d:
                    d[col] = ""
            return d

        data = [rec(r) for _, r in page.iterrows()]

        return jsonify({
            "draw": draw,
            "recordsTotal": len(df),
            "recordsFiltered": len(work),
            "data": data
        })

    except Exception as e:
        return jsonify({
            "draw": 1,
            "recordsTotal": 0,
            "recordsFiltered": 0,
            "data": [],
            "error": str(e)
        })