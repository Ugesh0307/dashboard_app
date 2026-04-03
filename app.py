from flask import Flask
from helpers.file_utils import df_load_all, BASE_PATH
from helpers.common_utils import STAGING_DF, LIVE_DF

# Blueprints
from routes.basic_routes import basic_bp
from routes.upload_routes import upload_bp
from routes.dedup_routes import dedup_bp
from routes.analysis_routes import analysis_bp
from routes.employees_routes import employees_bp
from routes.push_routes import push_bp

app = Flask(__name__)
app.config["UPLOAD_FOLDER"] = BASE_PATH

# Load DataFrames on startup
def init_data():
    global STAGING_DF, LIVE_DF
    STAGING_DF, LIVE_DF = df_load_all()

@app.before_request
def startup():
    if not hasattr(app, "_init"):
        init_data()
        app._init = True

# Register Blueprints
app.register_blueprint(basic_bp)
app.register_blueprint(upload_bp)
app.register_blueprint(dedup_bp)
app.register_blueprint(analysis_bp)
app.register_blueprint(employees_bp)
app.register_blueprint(push_bp)

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, debug=True)