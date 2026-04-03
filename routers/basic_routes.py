from flask import Blueprint, render_template

basic_bp = Blueprint("basic", __name__)

@basic_bp.get("/")
def analysis():
    return render_template('analysis.html', page_title='Bench Dashboard - Data Analysis')

@basic_bp.get("/all")
def all_candidates():
    return render_template("list.html", title="All Candidates", preset_status="")

@basic_bp.get("/selected")
def selected():
    return render_template("list.html", title="Selected Candidates", preset_status="selected")

@basic_bp.get("/rejected")
def rejected():
    return render_template("list.html", title="Rejected Candidates", preset_status="rejected")

@basic_bp.get("/dashboard")
def dashboard():
    return render_template("list.html", title="Dashboard", preset_status="")