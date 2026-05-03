# { "Depends": "py-genlayer:1jb45aa8ynh2a9c9xn3b7qqh8sm5q93hwfp7jqmwsfhh8jpz09h6" }

from genlayer import *
import json
import typing

class RaceManager(gl.Contract):
    leaderboard_data: str

    def __init__(self):
        self.leaderboard_data = json.dumps([])

    @gl.public.write
    def submit_result(self, username: str, time_ms: int) -> bool:
        # Load current leaderboard
        current_data = json.loads(self.leaderboard_data)
        
        # Add the new result
        current_data.append({"username": username, "time_ms": time_ms})
        
        # Sort by time_ms (fastest first)
        current_data.sort(key=lambda x: x["time_ms"])
        
        # Save back
        self.leaderboard_data = json.dumps(current_data)
        return True

    @gl.public.view
    def get_leaderboard(self) -> str:
        return self.leaderboard_data
