from app.api import routes_module as routes

# Re-export the merged routers for backwards compatibility
auth = routes.auth
health = routes.health
media = routes.media
rundowns = routes.rundowns
stories = routes.stories
websocket = routes.websocket
output = routes.output

__all__ = ["auth", "health", "media", "rundowns", "stories", "websocket", "output"]

