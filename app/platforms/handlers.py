"""
Message handlers per platform. Only standard (text) webhook posts are supported in
this localhost clone — rich/updatable cards and their Secrets Manager tokens from the
original service are intentionally omitted.
"""

import re

from .base import Google, Mattermost, Slack


class MessageHandler:
    def __init__(self, hook: dict, comms_object):
        self.platform = hook["platform"]
        self.comms_object = comms_object

    def create_post(self, message="This is a test message"):
        return self.comms_object.create_standard_post(self._format(message))

    def _format(self, message, platform="mattermost"):
        text = message.get("text", "") if isinstance(message, dict) else str(message)
        if platform == "google":
            text = text.replace("**", "<b>").replace("~~", "<s>").replace("*", "<i>")
            text = text.replace("<b>", "*").replace("<s>", "~").replace("<i>", "_")
            link_pattern = r"\[(.*?)\]\((https?://[^\)]+)\)"
            text = re.sub(
                link_pattern,
                lambda m: f"<{m.group(2)}|{m.group(1)}>",
                text,
            )
        return {"text": text}


class MattermostHandler(MessageHandler):
    def __init__(self, hook: dict):
        super().__init__(hook, Mattermost(url=hook["url"]))

    def create_post(self, message="This is a test message"):
        return self.comms_object.create_standard_post(
            self._format(message, platform="mattermost")
        )


class GoogleChatHandler(MessageHandler):
    def __init__(self, hook: dict):
        super().__init__(hook, Google(url=hook["url"]))

    def create_post(self, message="This is a test message"):
        return self.comms_object.create_standard_post(
            self._format(message, platform="google")
        )


class SlackChatHandler(MessageHandler):
    def __init__(self, hook: dict):
        super().__init__(hook, Slack(url=hook["url"]))

    def create_post(self, message="This is a test message"):
        return self.comms_object.create_standard_post(
            self._format(message, platform="slack")
        )


def platform_object_builder(hook: dict):
    match hook.get("platform"):
        case "mattermost":
            return MattermostHandler(hook)
        case "google":
            return GoogleChatHandler(hook)
        case "slack":
            return SlackChatHandler(hook)
        case _:
            return None
