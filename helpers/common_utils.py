import threading
import pandas as pd

lock = threading.Lock()
STAGING_DF = None
LIVE_DF = None

REQUIRED_COLUMNS = ['Comments', 'Evaluated by', 'Status', 'Updated At']